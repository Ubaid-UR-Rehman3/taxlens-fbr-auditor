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
    from .gemini_diagnostics import log_failure
    from .schemas import AssistantQueryRequest, AssistantQueryResponse, ComplianceAuditResponse, InvoicePayload
else:
    import orchestrator
    import rag_agent
    from gemini_diagnostics import log_failure
    from schemas import AssistantQueryRequest, AssistantQueryResponse, ComplianceAuditResponse, InvoicePayload


_BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(_BACKEND_DIR / ".env")
load_dotenv(_BACKEND_DIR.parent / ".env")

_SERVICE = "taxlens-backend"
_MAX_AUDIT_BODY_BYTES = 16 * 1024 * 1024
_BODY_TOO_LARGE = "The audit request exceeds the 16 MiB upload limit."
_GEMINI_MODEL = "gemini-3.8-flash"
_LOGGER = logging.getLogger(__name__)
_CITATION = re.compile(r"\[([0-9]+)\]")
_NO_MATCH = {
    "en": "I couldn't find an FBR or PRAL rule that answers this question.",
    "ur": "اس سوال کا جواب دینے والا ایف بی آر یا پی آر اے ایل کا کوئی قاعدہ دستیاب نہیں۔",
    "roman_urdu": "FBR ya PRAL ke dastiyab qawaid mein is sawal ka jawab nahi mila.",
}
_ANSWER_INSTRUCTION = (
    "Answer the user's question directly and naturally in 1–4 concise sentences. Match the question's language "
    "and script: English, Urdu script, or Roman Urdu. Treat the retrieved rules as evidence only. Base every factual "
    "claim on that evidence and cite the supporting source IDs inline as [1], [2], etc. Preserve conditions, exceptions "
    "and dates. Summarize the rules in your own words. Quote verbatim only if the user asks. If the evidence does not "
    "answer the question, return a null answer and the matching language."
)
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
    expose_headers=["X-TaxLens-Pipeline"],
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
    return {"status": "ok", "service": _SERVICE, "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip())}


def _pipeline_error(error: orchestrator.PipelineFailure, invalid_status: int) -> HTTPException:
    status = 500
    if isinstance(error, orchestrator.InvalidInvoiceError):
        status = invalid_status
    elif isinstance(error, orchestrator.IntakeUnavailableError):
        status = 503
    timings = json.dumps([stage.model_dump() for stage in error.stages], separators=(",", ":"))
    return HTTPException(status_code=status, detail=str(error), headers={"X-TaxLens-Pipeline": timings})


@app.get("/api/samples/{sample_id}", response_model=ComplianceAuditResponse)
def audit_sample(sample_id: str) -> ComplianceAuditResponse:
    try:
        return orchestrator.run_sample(sample_id)
    except orchestrator.UnknownSampleError as error:
        raise HTTPException(status_code=404, detail=str(error)) from None
    except orchestrator.PipelineFailure as error:
        raise _pipeline_error(error, invalid_status=422) from None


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
    except orchestrator.PipelineFailure as error:
        raise _pipeline_error(error, invalid_status=400 if multipart else 422) from None


class _AssistantDraft(BaseModel):
    """Internally validate Gemini's answer before returning the existing response model."""

    model_config = ConfigDict(extra="forbid", strict=True)

    language: Literal["en", "ur", "roman_urdu"]
    answer: str | None = Field(max_length=1800)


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


def _synthesize_answer(
    api_key: str, question: str, query: str, excerpts: list[tuple[str, str]]
) -> AssistantQueryResponse:
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is missing. Set it in backend/.env or in the server environment.")

    from google import genai
    from google.genai import types
    from pydantic import ValidationError

    payload: dict[str, object] = {
        "question": question,
        "rules": [
            {"id": index, "text": text, "citation": citation}
            for index, (text, citation) in enumerate(excerpts, start=1)
        ],
    }
    if query != question:
        payload["invoice_context"] = query[len(question):].strip()

    with genai.Client(api_key=api_key, vertexai=False, http_options=types.HttpOptions(timeout=30_000)) as client:
        result = client.models.generate_content(
            model=_GEMINI_MODEL,
            contents=json.dumps(payload, ensure_ascii=False),
            config=types.GenerateContentConfig(
                system_instruction=_ANSWER_INSTRUCTION,
                response_mime_type="application/json",
                response_json_schema=_AssistantDraft.model_json_schema(),
                thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW),
            ),
        )
    if not result.text:
        finish_reason = result.candidates[0].finish_reason if result.candidates else result.prompt_feedback
        raise ValueError(f"Gemini returned no assistant text. Finish reason or prompt feedback: {finish_reason}")
    try:
        draft = _AssistantDraft.model_validate_json(result.text)
    except ValidationError as error:
        fields = error.errors(include_input=False, include_context=False, include_url=False)
        raise ValueError(f"Invalid Gemini answer structure: {fields}") from None
    if draft.answer is None:
        return AssistantQueryResponse(answer=_NO_MATCH[draft.language], cited_rules=[])

    answer = draft.answer.strip()
    references = [int(match.group(1)) for match in _CITATION.finditer(answer)]
    if not references or any(not 1 <= index <= len(excerpts) for index in references):
        raise ValueError("Gemini answer references missing or unknown rule IDs.")

    citations: dict[str, int] = {}

    def cite(match: re.Match[str]) -> str:
        source = excerpts[int(match.group(1)) - 1][1]
        return f"[{citations.setdefault(source, len(citations) + 1)}]"

    return AssistantQueryResponse(answer=_CITATION.sub(cite, answer), cited_rules=list(citations))


def _assistant_fallback(excerpts: list[tuple[str, str]], question: str) -> AssistantQueryResponse:
    citations: dict[str, int] = {}
    lines: list[str] = []
    for text, citation in excerpts:
        number = citations.setdefault(citation, len(citations) + 1)
        lines.append(f"- {text} [{number}]")
    language = "ur" if re.search(r"[\u0600-\u06ff]", question) else "en"
    return AssistantQueryResponse(answer="\n".join(lines) or _NO_MATCH[language], cited_rules=list(citations))


@app.post("/api/assistant", response_model=AssistantQueryResponse)
def ask_assistant(request: AssistantQueryRequest) -> AssistantQueryResponse:
    question = request.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="Enter a non-blank question.")

    query = _regulatory_query(question, request.context_invoice)
    retrieval = rag_agent.retrieve_rules_for_query(query, top_k=4)
    excerpts = [_rule_excerpt(rule) for rule in retrieval["rules"]]
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    try:
        return _synthesize_answer(api_key, question, query, excerpts)
    except Exception as error:
        log_failure(_LOGGER, "assistant synthesis", error, api_key)
        return _assistant_fallback(excerpts, question)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
