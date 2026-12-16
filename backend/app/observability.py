"""One structured log line per Ask request.

Each line is a JSON object on its own, which Render's log viewer and any
log search can filter by field. Capture routing and fallback outcomes without
retaining a visitor's free-text question.
"""

from __future__ import annotations

import json
import logging
import sys

ask_logger = logging.getLogger("civiclens.ask")
ask_logger.setLevel(logging.INFO)
# Uvicorn configures only its own loggers, so without a handler these lines
# would go nowhere. They do not propagate, so they are not printed twice.
if not ask_logger.handlers:
    _handler = logging.StreamHandler(sys.stdout)
    _handler.setFormatter(logging.Formatter("%(message)s"))
    ask_logger.addHandler(_handler)
ask_logger.propagate = False


def log_event(event: str, **fields) -> None:
    ask_logger.info(json.dumps({"event": event, **fields}, ensure_ascii=False, default=str))


def log_answer(result: dict, latency_ms: float) -> None:
    retrieval = result.get("retrieval") or {}
    log_event(
        "ask",
        intent=result.get("intent"),
        grounded=result.get("grounded"),
        generator=retrieval.get("generator"),
        ranking=retrieval.get("ranking"),
        fallback_reason=retrieval.get("fallback_reason"),
        evidence_ms=retrieval.get("evidence_ms"),
        selection_ms=retrieval.get("selection_ms"),
        numeric_check=result.get("numeric_check"),
        citations=len(result.get("citations") or []),
        latency_ms=round(latency_ms, 1),
    )
