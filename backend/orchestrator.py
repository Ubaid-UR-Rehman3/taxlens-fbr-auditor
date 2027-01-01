"""Run the TaxLens audit pipeline and expose deterministic sample invoices."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from time import perf_counter
from typing import Literal

if __package__:
    from . import intake_agent, python_auditor, rag_agent
    from .schemas import ComplianceAuditResponse, PipelineStage
else:
    import intake_agent
    import python_auditor
    import rag_agent
    from schemas import ComplianceAuditResponse, PipelineStage


class PipelineFailure(Exception):
    """An audit stopped, with timings for each stage it reached."""

    def __init__(self, message: str, stages: list[PipelineStage]) -> None:
        super().__init__(message)
        self.stages = stages


class InvalidInvoiceError(PipelineFailure, ValueError):
    """The intake agent could not parse or validate the submitted invoice."""


class IntakeUnavailableError(PipelineFailure, RuntimeError):
    """The intake agent could not use its extraction service."""


class UnknownSampleError(LookupError):
    """The requested sample ID has no fixture."""


_PKT = timezone(timedelta(hours=5), "PKT")
_SAMPLE_IDS = ("clean", "multi-error", "expired-72h")
_LOGGER = logging.getLogger(__name__)


@contextmanager
def _measure_stage(
    stages: list[PipelineStage], name: str, status: Literal["completed", "skipped"] = "completed"
) -> Iterator[None]:
    started = perf_counter()
    try:
        yield
    except Exception as error:
        stages.append(PipelineStage(stage_name=name, status="failed", duration_ms=round((perf_counter() - started) * 1000, 2)))
        if name == "Intake" and isinstance(error, ValueError):
            raise InvalidInvoiceError(str(error), stages) from error
        if name == "Intake" and isinstance(error, RuntimeError):
            raise IntakeUnavailableError(str(error), stages) from error
        _LOGGER.error("Audit stopped at %s (%s)", name, type(error).__name__)
        raise PipelineFailure(f"{name} did not complete ({type(error).__name__}). Please retry.", stages) from error
    else:
        stages.append(PipelineStage(stage_name=name, status=status, duration_ms=round((perf_counter() - started) * 1000, 2)))


def run_audit(
    data: bytes | dict[str, object], filename: str | None = None, *, sample_id: str | None = None
) -> ComplianceAuditResponse:
    """Run intake, lookup, audit, and response assembly for a single invoice."""
    stages: list[PipelineStage] = []
    with _measure_stage(stages, "Intake"):
        intake = intake_agent.intake_invoice(data, filename)
        invoice = intake["invoice"]

    with _measure_stage(stages, "FBR RAG", "completed" if invoice.items else "skipped"):
        lookups = [rag_agent.retrieve_hs_rule(item.hs_code, item.description) for item in invoice.items]

    with _measure_stage(stages, "Python Auditor"):
        audit = python_auditor.audit_invoice(invoice)

    with _measure_stage(stages, "Structured Output"):
        # RAG suggestions only populate HS findings. The auditor decides repairs and status.
        suggestions: dict[str, str] = {}
        for position, lookup in enumerate(lookups):
            rule = lookup["rule"]
            if lookup["match_type"] == "semantic_embedding" and rule is not None:
                suggestions[f"items[{position}].hs_code"] = rule["hs_code"]
        findings = [
            finding.model_copy(update={"expected_value": suggestions[finding.field]})
            if finding.status != "PASS" and finding.field in suggestions else finding
            for finding in audit["findings"]
        ]
        response = ComplianceAuditResponse(
            sample_id=sample_id,
            overall_status=audit["overall_status"],
            kpis=audit["kpis"],
            pipeline_stages=stages,
            findings=findings,
            corrected_fbr_json=audit["corrected_invoice"],
        )
    response.pipeline_stages.append(stages[-1])
    return response


def run_sample(sample_id: str) -> ComplianceAuditResponse:
    """Audit a fresh fixture using the current Pakistan calendar date."""
    if sample_id not in _SAMPLE_IDS:
        raise UnknownSampleError("Unknown sample ID. Choose clean, multi-error, or expired-72h.")

    today = datetime.now(_PKT).date()
    issued = today - timedelta(days=5) if sample_id == "expired-72h" else today
    item: dict[str, object] = {
        "description": "Hybrid solar inverter",
        "hs_code": "8504.4090",
        "uom": "PCS",
        "quantity": 1.0,
        "value_excluding_tax": 1000.0,
        "sales_tax_rate": 18.0,
        "sales_tax_amount": 180.0,
        "total_value": 1180.0,
    }
    invoice: dict[str, object] = {
        "invoice_number": f"SAMPLE-{sample_id.upper()}",
        "invoice_date": issued.isoformat(),
        "seller_ntn_cnic": "0123456",
        "buyer_ntn_cnic": "12345-1234567-1",
        "buyer_name": "TaxLens Sample Buyer",
        "items": [item],
    }
    if sample_id == "multi-error":
        invoice.update(seller_ntn_cnic="123", buyer_ntn_cnic="1234512345671", buyer_name=" ")
        item.update(uom="KG", sales_tax_rate=12.0, sales_tax_amount=120.0, total_value=1120.0)

    return run_audit(invoice, sample_id=sample_id)


if __name__ == "__main__":
    for sample, expected in (("clean", "READY"), ("multi-error", "BLOCKED"), ("expired-72h", "BLOCKED")):
        audit = run_sample(sample)
        assert audit.overall_status == expected, (sample, audit.overall_status)
        assert len(audit.pipeline_stages) == 4
        print(f"{sample} passed ({audit.overall_status}).")
