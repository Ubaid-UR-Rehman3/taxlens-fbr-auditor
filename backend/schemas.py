"""Shared JSON contracts for TaxLens agents and the React frontend."""

from datetime import date
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class _ContractModel(BaseModel):
    """Reject coercion, undeclared fields, and non-finite JSON numbers."""

    model_config = ConfigDict(strict=True, extra="forbid", allow_inf_nan=False)


class InvoiceItem(_ContractModel):
    """A single invoice line with amounts in rupees."""

    description: str
    hs_code: str
    uom: str
    quantity: float = Field(default=1.0, gt=0)
    value_excluding_tax: float
    sales_tax_rate: float = Field(description="Percentage, e.g. 18.0 for 18%.")
    sales_tax_amount: float
    total_value: float


class InvoicePayload(_ContractModel):
    """Invoice representation used by the TaxLens audit pipeline."""

    invoice_number: str
    invoice_date: str = Field(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$")
    seller_ntn_cnic: str
    buyer_ntn_cnic: str
    buyer_name: str
    invoice_type: Literal["Sale Invoice", "Debit Note", "Credit Note"] = "Sale Invoice"
    sale_type: str = "Goods at standard rate (default)"
    items: List[InvoiceItem]

    @field_validator("invoice_date")
    @classmethod
    def validate_invoice_date(cls, value: str) -> str:
        """Verify the calendar date while retaining the string on the wire."""
        date.fromisoformat(value)
        return value


class AuditFinding(_ContractModel):
    """A cited field-level check with short English and Urdu reasons."""

    field: str
    submitted_value: str
    expected_value: str
    status: Literal["PASS", "WARNING", "CRITICAL"]
    rule_citation: str
    short_reason_en: str
    short_reason_ur: str


class PipelineStage(_ContractModel):
    """Recorded outcome and execution time for an audit stage."""

    stage_name: str
    status: Literal["completed", "skipped", "failed"]
    duration_ms: float = Field(ge=0)


class AuditKPIs(_ContractModel):
    """Audit counts and sales tax difference in rupees."""

    total_checks: int
    errors_found: int
    critical_issues: int
    tax_difference_rs: float


class ComplianceAuditResponse(_ContractModel):
    """Structured audit result with findings and the corrected TaxLens payload."""

    sample_id: Optional[str] = None
    overall_status: Literal["READY", "BLOCKED"]
    kpis: AuditKPIs
    pipeline_stages: List[PipelineStage]
    findings: List[AuditFinding]
    corrected_fbr_json: InvoicePayload


class AssistantQueryRequest(_ContractModel):
    """A side-panel question with optional invoice context."""

    question: str
    context_invoice: Optional[InvoicePayload] = None


class AssistantQueryResponse(_ContractModel):
    """A side-panel answer and the rules used to ground it."""

    answer: str
    cited_rules: List[str]
