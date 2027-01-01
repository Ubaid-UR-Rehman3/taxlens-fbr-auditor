"""FastAPI entry point for the TaxLens audit and regulatory assistant."""

from __future__ import annotations

import json
import logging
import os
import re
from pathlib import Path
from typing import Literal, cast

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from python_multipart.exceptions import MultipartParseError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException
from starlette.types import Message

if __package__:
    from . import orchestrator, rag_agent
    from .schemas import AssistantQueryRequest, AssistantQueryResponse, ComplianceAuditResponse, InvoicePayload
else:
    import orchestrator
    import rag_agent
    from schemas import AssistantQueryRequest, AssistantQueryResponse, ComplianceAuditResponse, InvoicePayload


_BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(_BACKEND_DIR / ".env")
load_dotenv(_BACKEND_DIR.parent / ".env")

_SERVICE = "taxlens-backend"
_MAX_AUDIT_BODY_BYTES = 16 * 1024 * 1024
_BODY_TOO_LARGE = "The audit request exceeds the 16 MiB upload limit."
_GEMINI_MODEL = "gemini-3.8-flash"
_LOGGER = logging.getLogger(__name__)
_VALIDATE_REQUEST_BODY = {
    "requestBody": {
        "required": True,
        "content": {
            "application/json": {"schema": {"$ref": "#/components/schemas/InvoicePayload"}},
            "multipart/form-data": {"schema": {
                "type": "object",
                "properties": {"file": {"type": "string", "format": "binary"}},
                "required": ["file"],
            }},
        },
    },
}

app = FastAPI(title="TaxLens", separate_input_output_schemas=False)
_cors_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in _cors_origins if origin.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def _validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
    details = [
        {"loc": entry["loc"], "msg": entry["msg"], "type": entry["type"]}
        for entry in error.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": details})


def _bounded_request(request: Request, *, multipart: bool) -> Request:
    length = request.headers.get("content-length", "")
    if length.isdecimal() and (len(length) > 20 or int(length) > _MAX_AUDIT_BODY_BYTES):
        raise HTTPException(status_code=400, detail=_BODY_TOO_LARGE)

    received = 0

    async def receive() -> Message:
        nonlocal received
        message = await request.receive()
        if message["type"] == "http.request":
            received += len(message.get("body", b""))
            if received > _MAX_AUDIT_BODY_BYTES:
                if multipart:
                    # Starlette closes any spooled files when the multipart parser raises this.
                    raise MultiPartException(_BODY_TOO_LARGE)
                raise HTTPException(status_code=400, detail=_BODY_TOO_LARGE)
        return message

    return Request(request.scope, receive=receive)


async def _read_upload(request: Request) -> tuple[bytes, str | None]:
    try:
        async with request.form(max_files=1, max_fields=0) as form:
            upload = form.get("file")
            if not isinstance(upload, UploadFile):
                raise HTTPException(status_code=400, detail="Upload one file in the multipart field named file.")
            return await upload.read(), upload.filename
    except MultipartParseError:
        raise HTTPException(status_code=400, detail="Malformed multipart upload.") from None


@app.get("/health")
def health() -> dict[str, str | bool]:
    return {"status": "ok", "service": _SERVICE, "gemini_configured": bool(os.getenv("GEMINI_API_KEY"))}


@app.get("/api/samples/{sample_id}", response_model=ComplianceAuditResponse)
def audit_sample(sample_id: str) -> ComplianceAuditResponse:
    try:
        return orchestrator.run_sample(sample_id)
    except orchestrator.UnknownSampleError as error:
        raise HTTPException(status_code=404, detail=str(error)) from None


@app.post(
    "/api/validate",
    response_model=ComplianceAuditResponse,
    openapi_extra=_VALIDATE_REQUEST_BODY,
    responses={
        400: {"description": "Invalid upload"},
        422: {"description": "Invalid JSON invoice"},
        503: {"description": "Document extraction unavailable"},
    },
)
async def validate_invoice(request: Request) -> ComplianceAuditResponse:
    media_type = request.headers.get("content-type", "").partition(";")[0].strip().lower()
    multipart = media_type == "multipart/form-data"
    if not multipart and media_type not in ("", "application/json") and not media_type.endswith("+json"):
        raise HTTPException(status_code=400, detail="Send an application/json body or a multipart file upload.")

    bounded = _bounded_request(request, multipart=multipart)
    if multipart:
        data, filename = await _read_upload(bounded)
    else:
        data, filename = await bounded.body(), "invoice.json"

    try:
        return await run_in_threadpool(orchestrator.run_audit, data, filename)
    except orchestrator.InvalidInvoiceError as error:
        raise HTTPException(status_code=400 if multipart else 422, detail=str(error)) from None
    except orchestrator.IntakeUnavailableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from None


class _AnswerLayout(BaseModel):
    """Only these formatting choices may come from the Gemini response."""

    model_config = ConfigDict(extra="forbid", strict=True)

    rule_order: list[int] = Field(max_length=4)
    style: Literal["bullets", "numbered"]


def _regulatory_query(question: str, context: InvoicePayload | None) -> str:
    if context is None:
        return question

    # Include only tariff codes as retrieval hints, without sending invoice identifiers.
    codes: dict[str, None] = {}
    for item in context.items:
        match = re.fullmatch(r"([0-9]{4})\.?([0-9]{4})", item.hs_code.strip())
        if match:
            codes[f"{match[1]}.{match[2]}"] = None
            if len(codes) == 4:
                break
    return f"{question}\nInvoice HS codes: {', '.join(codes)}" if codes else question


def _rule_excerpt(rule: rag_agent.Rule) -> tuple[str, str]:
    if "hs_code" in rule:
        hs = cast(rag_agent.HSRule, rule)
        text = (
            f"HS {hs['hs_code']}. {hs['description'].rstrip('.')}. "
            f"Expected sales tax for the described case is {hs['expected_sales_tax_rate']:g}%. "
            f"Unit of measure is {hs['standard_uom']}."
        )
        return text, hs["sro_citation"]
    compliance = cast(rag_agent.ComplianceRule, rule)
    return f"{compliance['title']}. {compliance['description']}", compliance["citation"]


def _answer_layout(question: str, excerpts: list[tuple[str, str]]) -> _AnswerLayout:
    fallback = _AnswerLayout(rule_order=list(range(len(excerpts))), style="bullets")
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or not excerpts:
        return fallback

    try:
        from google import genai
        from google.genai import types

        entries = [{"index": index, "text": text} for index, (text, _) in enumerate(excerpts)]
        with genai.Client(api_key=api_key, vertexai=False, http_options=types.HttpOptions(timeout=12_000)) as client:
            result = client.models.generate_content(
                model=_GEMINI_MODEL,
                contents=json.dumps({"question": question, "rules": entries}, ensure_ascii=False),
                config=types.GenerateContentConfig(
                    system_instruction=(
                        "Format a concise FBR answer by selecting and ordering only the zero-based rule indexes "
                        "that answer the question. Select an empty list if the rules do not answer it. "
                        "Choose a numbered list for ordered steps or bullets otherwise. Do not generate answer text."
                    ),
                    response_mime_type="application/json",
                    response_json_schema=_AnswerLayout.model_json_schema(),
                ),
            )
        layout = _AnswerLayout.model_validate_json(result.text or "")
        order = layout.rule_order
        if len(order) == len(set(order)) and all(0 <= index < len(excerpts) for index in order):
            return layout
    except Exception as error:
        _LOGGER.debug("Gemini assistant formatting unavailable (%s)", type(error).__name__)
    return fallback


@app.post("/api/assistant", response_model=AssistantQueryResponse)
def ask_assistant(request: AssistantQueryRequest) -> AssistantQueryResponse:
    question = request.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="Enter a non-blank question.")

    query = _regulatory_query(question, request.context_invoice)
    retrieval = rag_agent.retrieve_rules_for_query(query, top_k=4)
    excerpts = [_rule_excerpt(rule) for rule in retrieval["rules"]]
    layout = _answer_layout(query, excerpts)

    lines: list[str] = []
    citations: dict[str, int] = {}
    for position, index in enumerate(layout.rule_order, start=1):
        text, citation = excerpts[index]
        number = citations.setdefault(citation, len(citations) + 1)
        marker = f"{position}." if layout.style == "numbered" else "-"
        lines.append(f"{marker} {text} [{number}]")

    return AssistantQueryResponse(
        answer="\n".join(lines) if lines else "No matching FBR rules were found in the TaxLens knowledge base.",
        cited_rules=list(citations),
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
