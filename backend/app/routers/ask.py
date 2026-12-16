"""Natural-language question endpoint.

Thin by design. All routing, retrieval and guardrail logic lives in
app.rag.answer so it can be tested without an HTTP layer; this module only
handles transport concerns.
"""

from math import ceil
from time import perf_counter

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..database import get_db
from ..observability import log_answer, log_event
from ..rate_limit import client_key, limiter_from_env
from ..rag import store
from ..rag.answer import answer_question
from ..schemas import AskRequest, AskResponse, CorpusStats

router = APIRouter(prefix="/ask", tags=["assistant"])

# Per visitor, and a ceiling across everyone (see app.rate_limit).
visitor_limit = limiter_from_env("ASK_RATE_LIMIT", "10/60")
total_limit = limiter_from_env("ASK_TOTAL_RATE_LIMIT", "300/3600")


def enforce_rate_limit(request: Request) -> None:
    for scope, limiter, key in (
        ("visitor", visitor_limit, client_key(request)),
        ("total", total_limit, "all"),
    ):
        wait = limiter.hit(key)
        if wait is not None:
            log_event("ask_rate_limited", scope=scope)
            raise HTTPException(
                status_code=429,
                detail="Too many questions in a short time. Please wait a minute and try again.",
                headers={"Retry-After": str(max(1, ceil(wait)))},
            )


@router.post("", response_model=AskResponse, dependencies=[Depends(enforce_rate_limit)])
def ask(payload: AskRequest, db: Session = Depends(get_db)):
    """Answer a question about New Jersey municipal statistics.

    The response always reports which path produced it. `intent` of lookup
    or compare means the figures came from SQL with no model involved;
    explanatory or methodology means the answer was written from the
    records listed in `citations`, by the generator named in
    `retrieval.generator` (LLM_PROVIDER, or the extractive fallback).

    Lookups and comparisons can use SQL while the retrieval index is absent.
    Returns 429 with a Retry-After header when a visitor, or everyone together,
    has asked too many questions recently.
    """
    started = perf_counter()
    try:
        result = answer_question(db, payload.question)
    except Exception:
        log_event(
            "ask_failed", question=payload.question, latency_ms=round((perf_counter() - started) * 1000, 1)
        )
        raise
    log_answer(payload.question, result, (perf_counter() - started) * 1000)
    return result


@router.get("/corpus", response_model=CorpusStats, tags=["assistant"])
def corpus(db: Session = Depends(get_db)):
    """Index size and active embedding provider.

    Useful for confirming a deployment actually ran build_index, which is
    otherwise invisible: the API stays up and answers degrade silently.
    """
    return store.corpus_stats(db)
