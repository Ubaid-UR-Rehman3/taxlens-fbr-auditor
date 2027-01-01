"""Grounded FBR rule retrieval for invoice audits and the assistant side panel."""

from __future__ import annotations

import json
import logging
import os
import re
from collections import Counter
from copy import deepcopy
from dataclasses import dataclass
from functools import lru_cache
from math import fsum
from pathlib import Path
from threading import Lock
from time import perf_counter_ns
from typing import TYPE_CHECKING, Literal, TypedDict, cast

if __package__:
    from .gemini_diagnostics import log_failure
else:
    from gemini_diagnostics import log_failure

if TYPE_CHECKING:
    from numpy import float64
    from numpy.typing import NDArray


class HSRule(TypedDict):
    hs_code: str
    description: str
    standard_uom: str
    expected_sales_tax_rate: float
    sro_citation: str
    keywords: list[str]


class ComplianceRule(TypedDict):
    rule_id: str
    title: str
    description: str
    citation: str
    severity: Literal["CRITICAL", "WARNING"]


Rule = HSRule | ComplianceRule
SearchMatchType = Literal["semantic_embedding", "keyword_fallback"]


class HSRetrievalResult(TypedDict):
    rule: HSRule | None
    match_type: Literal["exact_hs"] | SearchMatchType
    duration_ms: int


class QueryRetrievalResult(TypedDict):
    rules: list[Rule]
    match_type: SearchMatchType
    duration_ms: int


class _KnowledgeBase(TypedDict):
    hs_codes: list[HSRule]
    compliance_rules: list[ComplianceRule]


@dataclass(frozen=True)
class _RuleIndex:
    hs_rules: tuple[HSRule, ...]
    hs_by_code: dict[str, HSRule]
    rules: tuple[Rule, ...]
    texts: tuple[str, ...]
    tokens: tuple[frozenset[str], ...]
    term_counts: Counter[str]


_RULES_PATH = Path(__file__).resolve().parents[1] / "data" / "fbr_rules.json"
_EMBEDDING_MODEL = "gemini-embedding-001"
_REQUEST_TIMEOUT_MS = 5_000
_DOCUMENT_EMBEDDING_LOCK = Lock()
_LOGGER = logging.getLogger(__name__)
_TOKEN_PATTERN = re.compile(r"(?<!\w)[0-9]{4}\.[0-9]{4}(?!\w)|[^\W_]+")
_STOP_WORDS = frozenset(
    "a an and are as at be by can do does for from how i in is it of on or "
    "should that the to was what when where which who why will with you".split()
)


def _normalize_hs_code(hs_code: str) -> str:
    return re.sub(r"[\s.]+", "", hs_code)


def _tokens(text: str) -> frozenset[str]:
    terms = _TOKEN_PATTERN.findall(text.casefold())
    return frozenset(term.replace(".", "") for term in terms if term not in _STOP_WORDS)


@lru_cache(maxsize=1)
def _load_index() -> _RuleIndex:
    with _RULES_PATH.open(encoding="utf-8") as source:
        knowledge = cast(_KnowledgeBase, json.load(source))

    hs_rules = tuple(knowledge["hs_codes"])
    compliance_rules = tuple(knowledge["compliance_rules"])
    hs_texts = tuple(
        f"HS code {rule['hs_code']}. {rule['description']}. "
        f"Unit of measure {rule['standard_uom']}. "
        f"Expected sales tax {rule['expected_sales_tax_rate']:g}%. "
        f"Invoice terms: {', '.join(rule['keywords'])}."
        for rule in hs_rules
    )
    compliance_texts = tuple(
        f"{rule['title']}. {rule['description']}" for rule in compliance_rules
    )
    # The HS rows come first so both retrieval paths can use the same matrix.
    texts = hs_texts + compliance_texts
    tokens = tuple(_tokens(text) for text in texts)
    return _RuleIndex(
        hs_rules=hs_rules,
        hs_by_code={_normalize_hs_code(rule["hs_code"]): rule for rule in hs_rules},
        rules=hs_rules + compliance_rules,
        texts=texts,
        tokens=tokens,
        term_counts=Counter(term for document in tokens for term in document),
    )


def _embed(
    api_key: str,
    texts: tuple[str, ...],
    task_type: Literal["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY"],
) -> NDArray[float64]:
    # Exact and keyword retrieval also work in environments without these packages.
    import numpy as np
    from google import genai
    from google.genai import types

    with genai.Client(
        api_key=api_key,
        vertexai=False,
        http_options=types.HttpOptions(timeout=_REQUEST_TIMEOUT_MS),
    ) as client:
        response = client.models.embed_content(
            model=_EMBEDDING_MODEL,
            contents=list(texts),
            config=types.EmbedContentConfig(task_type=task_type, output_dimensionality=768),
        )

    embeddings = response.embeddings or []
    if len(embeddings) != len(texts) or any(not embedding.values for embedding in embeddings):
        raise ValueError("Gemini returned missing embeddings")

    vectors = np.asarray([embedding.values for embedding in embeddings], dtype=np.float64)
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    if not np.all(np.isfinite(norms) & (norms > 0)):
        raise ValueError("Gemini returned invalid embeddings")
    return vectors / norms


@lru_cache(maxsize=1)
def _document_embeddings(api_key: str, texts: tuple[str, ...]) -> NDArray[float64]:
    return _embed(api_key, texts, "RETRIEVAL_DOCUMENT")


@lru_cache(maxsize=128)
def _query_embedding(api_key: str, query: str) -> NDArray[float64]:
    return _embed(api_key, (query,), "RETRIEVAL_QUERY")[0]


def _keyword_rank(index: _RuleIndex, query: str, candidate_count: int, top_k: int) -> list[int]:
    query_tokens = _tokens(query)
    scores = [
        fsum(1 / index.term_counts[term] for term in query_tokens & document)
        for document in index.tokens[:candidate_count]
    ]
    ranked = sorted(range(candidate_count), key=scores.__getitem__, reverse=True)
    return [position for position in ranked if scores[position] > 0][:top_k]


def _rank(
    index: _RuleIndex, query: str, candidate_count: int, top_k: int
) -> tuple[list[int], SearchMatchType]:
    query = query.strip()
    if not query or candidate_count == 0 or top_k <= 0:
        return [], "keyword_fallback"

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if api_key:
        try:
            # Concurrent first requests share a single document embedding batch.
            with _DOCUMENT_EMBEDDING_LOCK:
                documents = _document_embeddings(api_key, index.texts)
            query_vector = _query_embedding(api_key, query)
            # A dot product of unit vectors is cosine similarity.
            scores = documents[:candidate_count] @ query_vector
            ranked = sorted(range(candidate_count), key=lambda row: float(scores[row]), reverse=True)
            return ranked[:top_k], "semantic_embedding"
        except Exception as error:
            # SDK, transport, and invalid response failures all use local retrieval.
            log_failure(_LOGGER, "embedding retrieval", error, api_key)

    return _keyword_rank(index, query, candidate_count, top_k), "keyword_fallback"


def retrieve_hs_rule(hs_code: str, description: str) -> HSRetrievalResult:
    """Find one HS rule by code, then by description. An empty result has rule=None."""
    started = perf_counter_ns()
    index = _load_index()
    rule = index.hs_by_code.get(_normalize_hs_code(hs_code))
    match_type: Literal["exact_hs"] | SearchMatchType = "exact_hs"
    if rule is None:
        ranked, match_type = _rank(index, description, len(index.hs_rules), top_k=1)
        if ranked:
            rule = index.hs_rules[ranked[0]]

    result = deepcopy(rule)
    return {
        "rule": result,
        "match_type": match_type,
        "duration_ms": (perf_counter_ns() - started) // 1_000_000,
    }


def retrieve_rules_for_query(query: str, top_k: int = 4) -> QueryRetrievalResult:
    """Rank HS and compliance rules together for a side-panel question."""
    started = perf_counter_ns()
    index = _load_index()
    ranked, match_type = _rank(index, query, len(index.rules), top_k)
    rules = [deepcopy(index.rules[position]) for position in ranked]
    return {
        "rules": rules,
        "match_type": match_type,
        "duration_ms": (perf_counter_ns() - started) // 1_000_000,
    }
