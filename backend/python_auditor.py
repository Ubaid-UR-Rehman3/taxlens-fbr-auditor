"""Deterministic invoice checks and repairs for the TaxLens audit pipeline."""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from functools import cache
from math import isfinite
from sys import float_info
from time import perf_counter_ns
from typing import Literal, TypedDict, cast

if __package__:
    from .rag_agent import ComplianceRule, _keyword_rank, _load_index, retrieve_hs_rule
    from .schemas import AuditFinding, AuditKPIs, InvoiceItem, InvoicePayload
else:
    from rag_agent import ComplianceRule, _keyword_rank, _load_index, retrieve_hs_rule
    from schemas import AuditFinding, AuditKPIs, InvoiceItem, InvoicePayload


class InvoiceAuditResult(TypedDict):
    """The findings, repaired payload, metrics, and runtime of an invoice audit."""

    findings: list[AuditFinding]
    corrected_invoice: InvoicePayload
    kpis: AuditKPIs
    overall_status: Literal["READY", "BLOCKED"]
    duration_ms: int


_FindingStatus = Literal["PASS", "WARNING", "CRITICAL"]
_PKT = timezone(timedelta(hours=5), "PKT")
_DATE_PATTERN = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
_TAX_ID_PATTERN = re.compile(r"[0-9]{7}(?:-[0-9])?|[0-9]{5}-[0-9]{7}-[0-9]")
_HS_CODE_PATTERN = re.compile(r"[0-9]{4}\.?[0-9]{4}")
_TOLERANCE_RS = Decimal("1.00")
_MAX_FLOAT = Decimal(str(float_info.max))
_REQUIRED_FIELDS = ("invoice_number", "invoice_date", "seller_ntn_cnic", "buyer_ntn_cnic", "buyer_name")
_TAX_ID_FIELDS = ("seller_ntn_cnic", "buyer_ntn_cnic")


@cache
def _citation(rule_id: str) -> str:
    for rule in _load_index().rules:
        if "rule_id" in rule:
            compliance_rule = cast(ComplianceRule, rule)
            if compliance_rule["rule_id"] == rule_id:
                return compliance_rule["citation"]
    raise KeyError(rule_id)


def _finding(
    field: str,
    submitted: str | None,
    expected: str,
    status: _FindingStatus,
    citation: str,
    reason_en: str,
    reason_ur: str,
) -> AuditFinding:
    return AuditFinding(
        field=field,
        submitted_value=submitted if submitted is not None else "",
        expected_value=expected,
        status=status,
        rule_citation=citation,
        short_reason_en=reason_en,
        short_reason_ur=reason_ur,
    )


def _check_required_fields(invoice: InvoicePayload, findings: list[AuditFinding]) -> None:
    citation = _citation("FBR_DI_V112_REQUIRED_FIELDS")
    for field in _REQUIRED_FIELDS:
        value: str | None = getattr(invoice, field, None)
        present = bool(value and value.strip())
        findings.append(_finding(
            field, value, "Non-blank value", "PASS" if present else "CRITICAL", citation,
            "Required field is present." if present else "Required field is missing or blank.",
            "لازمی خانہ پُر ہے۔" if present else "لازمی خانہ خالی ہے۔",
        ))

    item_count = len(getattr(invoice, "items", None) or [])
    findings.append(_finding(
        "items", str(item_count), "At least one item", "PASS" if item_count else "CRITICAL", citation,
        "Invoice has at least one item." if item_count else "Add at least one invoice item.",
        "انوائس میں کم از کم ایک آئٹم موجود ہے۔" if item_count else "انوائس میں کم از کم ایک آئٹم شامل کریں۔",
    ))


def _check_tax_id(field: str, value: str, findings: list[AuditFinding]) -> str:
    valid = _TAX_ID_PATTERN.fullmatch(value) is not None
    corrected = value
    if not valid:
        if _TAX_ID_PATTERN.fullmatch(value.strip()):
            corrected = value.strip()
        elif re.fullmatch(r"[0-9\s-]+", value):
            digits = re.sub(r"[\s-]+", "", value)
            if len(digits) == 13:
                corrected = f"{digits[:5]}-{digits[5:12]}-{digits[12:]}"

    citation = f"{_citation('FBR_NTN_FORMAT')} | {_citation('FBR_CNIC_FORMAT')}"
    expected = corrected if corrected != value else "NNNNNNN, NNNNNNN-N, or XXXXX-XXXXXXX-X"
    findings.append(_finding(
        field, value, expected, "PASS" if valid else "CRITICAL", citation,
        "Tax ID format is valid." if valid else "Tax ID must be a valid NTN or CNIC.",
        "ٹیکس شناختی نمبر کی ساخت درست ہے۔" if valid else "درست این ٹی این یا شناختی کارڈ نمبر درکار ہے۔",
    ))
    return corrected


def _check_invoice_date(value: str, today: date, findings: list[AuditFinding]) -> None:
    try:
        if not _DATE_PATTERN.fullmatch(value):
            raise ValueError("Invoice date must use YYYY-MM-DD")
        issued = date.fromisoformat(value)
    except ValueError:
        findings.append(_finding(
            "invoice_date", value, "YYYY-MM-DD", "CRITICAL", _citation("FBR_DI_V112_REQUIRED_FIELDS"),
            "Enter a valid date in YYYY-MM-DD format.", "درست تاریخ سال، مہینہ، دن کی ترتیب میں درج کریں۔",
        ))
        return

    age_days = (today - issued).days
    status: _FindingStatus = "PASS"
    reason_en = "Invoice date is within the three-day window."
    reason_ur = "انوائس کی تاریخ تین دن کی حد کے اندر ہے۔"
    if age_days > 3:
        status = "CRITICAL"
        reason_en = "Invoice is outside the 72-hour self-service window."
        reason_ur = "انوائس میں خود تبدیلی یا منسوخی کی 72 گھنٹے کی مہلت گزر چکی ہے۔"
    elif age_days < 0:
        status = "WARNING"
        reason_en = "Invoice date is in the future."
        reason_ur = "انوائس کی تاریخ آج کے بعد کی ہے۔"

    findings.append(_finding(
        "invoice_date", value, f"Within 3 calendar days through {today.isoformat()} (PKT)",
        status, _citation("FBR_DI_72_HOUR_WINDOW"), reason_en, reason_ur,
    ))


def _suggest_hs_code(description: str) -> str | None:
    # Reuse the RAG index's local ranking without entering its Gemini search path.
    index = _load_index()
    ranked = _keyword_rank(index, description, len(index.hs_rules), top_k=1)
    return index.hs_rules[ranked[0]]["hs_code"] if ranked else None


def _check_hs_rule(
    item: InvoiceItem, corrected: InvoiceItem, prefix: str, findings: list[AuditFinding]
) -> None:
    # An empty description restricts the public lookup to exact matching.
    result = retrieve_hs_rule(item.hs_code, "")
    rule = result["rule"] if result["match_type"] == "exact_hs" else None
    valid_format = _HS_CODE_PATTERN.fullmatch(re.sub(r"\s+", "", item.hs_code)) is not None
    if not valid_format or rule is None:
        suggested = rule["hs_code"] if rule is not None else _suggest_hs_code(item.description)
        reason_ur = (
            "یہ ایچ ایس کوڈ قواعد کی فہرست میں نہیں ہے۔"
            if valid_format else "ایچ ایس کوڈ خالی ہے یا اس کی ساخت غلط ہے۔"
        )
        findings.append(_finding(
            f"{prefix}.hs_code", item.hs_code, suggested or "Verified eight-digit HS code",
            "WARNING" if valid_format else "CRITICAL", _citation("FBR_DI_V112_REQUIRED_FIELDS"),
            "HS code is outside the rule index." if valid_format else "HS code is missing or malformed.",
            reason_ur,
        ))
        return

    findings.append(_finding(
        f"{prefix}.hs_code", item.hs_code, rule["hs_code"], "PASS", _citation("FBR_DI_V112_REQUIRED_FIELDS"),
        "HS code matches the rule index.", "ایچ ایس کوڈ قواعد کی فہرست سے مطابقت رکھتا ہے۔",
    ))

    corrected.uom = rule["standard_uom"]
    uom_matches = item.uom == corrected.uom
    findings.append(_finding(
        f"{prefix}.uom", item.uom, corrected.uom, "PASS" if uom_matches else "WARNING",
        _citation("FBR_DI_V112_REQUIRED_FIELDS"),
        "Unit matches the HS rule." if uom_matches else "Unit differs from the HS rule.",
        "پیمائش کی اکائی ایچ ایس قاعدے کے مطابق ہے۔" if uom_matches else "پیمائش کی اکائی ایچ ایس قاعدے سے مختلف ہے۔",
    ))

    corrected.sales_tax_rate = rule["expected_sales_tax_rate"]
    rate_matches = item.sales_tax_rate == corrected.sales_tax_rate
    reason_ur = (
        "سیلز ٹیکس کی شرح ایچ ایس قاعدے کے مطابق ہے۔"
        if rate_matches else "سیلز ٹیکس کی شرح ایچ ایس قاعدے سے مختلف ہے۔"
    )
    findings.append(_finding(
        f"{prefix}.sales_tax_rate", f"{item.sales_tax_rate}%", f"{corrected.sales_tax_rate}%",
        "PASS" if rate_matches else "CRITICAL", rule["sro_citation"],
        "Sales tax rate matches the HS rule." if rate_matches else "Sales tax rate differs from the HS rule.",
        reason_ur,
    ))


def _check_amount(
    field: str, submitted: float, expected: float, findings: list[AuditFinding]
) -> Decimal:
    citation = _citation("FBR_DI_V112_REQUIRED_FIELDS")
    if not isfinite(expected):
        findings.append(_finding(
            field, str(submitted), "Representable rupee amount", "CRITICAL", citation,
            "Calculated amount exceeds the supported range.", "حساب شدہ رقم قابلِ قبول حد سے باہر ہے۔",
        ))
        return Decimal("Infinity")

    # Decimal comparison preserves the inclusive one-rupee boundary for float inputs.
    delta = abs(Decimal(str(submitted)) - Decimal(str(expected)))
    within_tolerance = delta <= _TOLERANCE_RS
    findings.append(_finding(
        field, str(submitted), f"{expected:.2f}", "PASS" if within_tolerance else "CRITICAL", citation,
        "Amount is within Rs. 1.00 of expected." if within_tolerance else "Amount differs by more than Rs. 1.00.",
        "متوقع رقم سے فرق ایک روپے یا اس سے کم ہے۔" if within_tolerance else "متوقع رقم سے فرق ایک روپے سے زیادہ ہے۔",
    ))
    return delta


def _check_item(
    position: int, item: InvoiceItem, corrected: InvoiceItem, findings: list[AuditFinding]
) -> Decimal:
    prefix = f"items[{position}]"
    _check_hs_rule(item, corrected, prefix, findings)

    # An exact rule supplies the tax rate. Unverified lines use the submitted rate.
    tax = round(item.value_excluding_tax * (corrected.sales_tax_rate / 100.0), 2)
    total = round(item.value_excluding_tax + tax, 2)
    tax_delta = _check_amount(f"{prefix}.sales_tax_amount", item.sales_tax_amount, tax, findings)
    _check_amount(f"{prefix}.total_value", item.total_value, total, findings)
    if isfinite(tax):
        corrected.sales_tax_amount = tax
    if isfinite(total):
        corrected.total_value = total
    return tax_delta


def audit_invoice(invoice: InvoicePayload, *, today: date | None = None) -> InvoiceAuditResult:
    """Audit the submitted invoice using the Pakistan date and return a repaired copy."""
    started = perf_counter_ns()
    today = today if today is not None else datetime.now(_PKT).date()
    corrected = invoice.model_copy(deep=True)
    findings: list[AuditFinding] = []
    _check_required_fields(invoice, findings)

    for field in _TAX_ID_FIELDS:
        value: str | None = getattr(invoice, field, None)
        if value and value.strip():
            setattr(corrected, field, _check_tax_id(field, value, findings))

    invoice_date = getattr(invoice, "invoice_date", None)
    if invoice_date and invoice_date.strip():
        _check_invoice_date(invoice_date, today, findings)

    original_items = getattr(invoice, "items", None) or []
    corrected_items = getattr(corrected, "items", None) or []
    tax_difference = Decimal(0)
    for position, (item, corrected_item) in enumerate(zip(original_items, corrected_items)):
        tax_difference += _check_item(position, item, corrected_item, findings)

    critical_issues = sum(finding.status == "CRITICAL" for finding in findings)
    kpis = AuditKPIs(
        total_checks=len(findings),
        errors_found=sum(finding.status != "PASS" for finding in findings),
        critical_issues=critical_issues,
        # Keep the KPI representable when the submitted amounts exceed float range in aggregate.
        tax_difference_rs=round(float(min(tax_difference, _MAX_FLOAT)), 2),
    )
    return {
        "findings": findings,
        "corrected_invoice": corrected,
        "kpis": kpis,
        "overall_status": "BLOCKED" if critical_issues else "READY",
        "duration_ms": (perf_counter_ns() - started) // 1_000_000,
    }


if __name__ == "__main__":
    audit_date = date(2027, 1, 1)
    clean_item = InvoiceItem(
        description="Solar inverter", hs_code="8504.4090", uom="PCS",
        value_excluding_tax=1000.0, sales_tax_rate=18.0, sales_tax_amount=180.0, total_value=1180.0,
    )
    clean = InvoicePayload(
        invoice_number="SMOKE-001", invoice_date=audit_date.isoformat(), seller_ntn_cnic="0123456-7",
        buyer_ntn_cnic="12345-1234567-1", buyer_name="Smoke Test Buyer", items=[clean_item],
    )
    assert audit_invoice(clean, today=audit_date)["overall_status"] == "READY"

    bad_item = clean_item.model_copy(update={
        "uom": "KG", "sales_tax_rate": 12.0, "sales_tax_amount": 120.0, "total_value": 1120.0,
    })
    bad = clean.model_copy(update={"invoice_number": " ", "buyer_ntn_cnic": "1234512345671", "items": [bad_item]})
    blocked = audit_invoice(bad, today=audit_date)
    assert blocked["overall_status"] == "BLOCKED" and blocked["kpis"].critical_issues > 1
    assert blocked["corrected_invoice"].items[0] == clean_item
    assert blocked["corrected_invoice"].buyer_ntn_cnic == clean.buyer_ntn_cnic
    print("Smoke test passed (READY and BLOCKED).")
