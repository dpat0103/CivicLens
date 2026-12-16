"""Rate limits, question length and structured logs on /ask (#23)."""

import json
import logging

import pytest
from fastapi.testclient import TestClient

from app.database import get_db
from app.main import app
from app.observability import ask_logger
from app.rate_limit import RateLimiter, limiter_from_env
from app.routers import ask as ask_router
from app.schemas import MAX_QUESTION_LENGTH

QUESTION = "What is the median rent in Montclair?"


@pytest.fixture
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def ask_log():
    records = []

    class Capture(logging.Handler):
        def emit(self, record):
            records.append(json.loads(record.getMessage()))

    handler = Capture()
    ask_logger.addHandler(handler)
    yield records
    ask_logger.removeHandler(handler)


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def test_sliding_window():
    clock = Clock()
    limiter = RateLimiter(2, 60, clock)
    assert limiter.hit("a") is None
    clock.now += 10
    assert limiter.hit("a") is None
    assert limiter.hit("a") == pytest.approx(50)
    assert limiter.hit("b") is None, "each visitor has their own window"
    clock.now += 50
    assert limiter.hit("a") is None, "the first hit has left the window"
    assert limiter.hit("a") is not None


def test_blocked_hits_do_not_extend_the_wait():
    clock = Clock()
    limiter = RateLimiter(1, 60, clock)
    limiter.hit("a")
    for _ in range(5):
        clock.now += 10
        limiter.hit("a")
    clock.now += 10
    assert limiter.hit("a") is None


def test_idle_visitors_are_swept():
    clock = Clock()
    limiter = RateLimiter(1, 60, clock)
    limiter.SWEEP_EVERY = 3
    limiter.hit("a")
    limiter.hit("b")
    clock.now += 61
    limiter.hit("c")
    assert set(limiter._hits) == {"c"}


def test_limits_from_the_environment(monkeypatch):
    monkeypatch.setenv("TEST_LIMIT", "5/30")
    limiter = limiter_from_env("TEST_LIMIT", "0")
    assert (limiter.limit, limiter.window) == (5, 30)
    monkeypatch.setenv("TEST_LIMIT", "0")
    assert limiter_from_env("TEST_LIMIT", "1/1").hit("a") is None
    monkeypatch.setenv("TEST_LIMIT", "ten a minute")
    with pytest.raises(ValueError, match="TEST_LIMIT"):
        limiter_from_env("TEST_LIMIT", "0")


def test_visitor_limit_returns_429_with_retry_after(monkeypatch, client, ask_log):
    monkeypatch.setattr(ask_router, "visitor_limit", RateLimiter(2, 60))
    assert client.post("/ask", json={"question": QUESTION}).status_code == 200
    assert client.post("/ask", json={"question": QUESTION}).status_code == 200
    blocked = client.post("/ask", json={"question": QUESTION})
    assert blocked.status_code == 429
    assert 1 <= int(blocked.headers["retry-after"]) <= 60
    assert "wait a minute" in blocked.json()["detail"]
    assert ask_log[-1] == {"event": "ask_rate_limited", "scope": "visitor"}


def test_total_limit_applies_across_visitors(monkeypatch, client):
    monkeypatch.setattr(ask_router, "total_limit", RateLimiter(1, 3600))
    monkeypatch.setenv("RATE_LIMIT_PROXY_HOPS", "1")
    first = client.post("/ask", json={"question": QUESTION}, headers={"X-Forwarded-For": "198.51.100.1"})
    second = client.post("/ask", json={"question": QUESTION}, headers={"X-Forwarded-For": "198.51.100.2"})
    assert (first.status_code, second.status_code) == (200, 429)


def test_forwarded_address_is_read_from_the_trusted_end(monkeypatch, client):
    # A visitor can put anything at the left of X-Forwarded-For. The proxy's
    # own entry is the rightmost one, so changing the left part must not
    # reset the visitor's count.
    monkeypatch.setattr(ask_router, "visitor_limit", RateLimiter(1, 60))
    monkeypatch.setenv("RATE_LIMIT_PROXY_HOPS", "1")
    first = client.post(
        "/ask", json={"question": QUESTION}, headers={"X-Forwarded-For": "1.1.1.1, 203.0.113.9"}
    )
    forged = client.post(
        "/ask", json={"question": QUESTION}, headers={"X-Forwarded-For": "2.2.2.2, 203.0.113.9"}
    )
    other = client.post("/ask", json={"question": QUESTION}, headers={"X-Forwarded-For": "203.0.113.10"})
    assert (first.status_code, forged.status_code, other.status_code) == (200, 429, 200)


@pytest.mark.parametrize("question", ["", "   ", "x" * (MAX_QUESTION_LENGTH + 1)])
def test_question_length_is_capped(client, question):
    assert client.post("/ask", json={"question": question}).status_code == 422


def test_question_is_trimmed(client):
    body = client.post("/ask", json={"question": f"  {QUESTION}  "}).json()
    assert body["question"] == QUESTION


def test_one_structured_line_per_question(client, ask_log):
    client.post("/ask", json={"question": QUESTION})
    client.post("/ask", json={"question": "Tell me about housing in Montclair"})
    assert [entry["event"] for entry in ask_log] == ["ask", "ask"]
    lookup, explanatory = ask_log
    assert lookup["intent"] == "lookup"
    assert lookup["numeric_check"] == "not_applicable"
    assert explanatory["generator"] == "extractive"
    assert explanatory["ranking"] == "hybrid"
    assert explanatory["evidence_ms"] >= 0
    assert explanatory["selection_ms"] >= 0
    assert explanatory["numeric_check"] == "passed"
    for entry in ask_log:
        assert set(entry) == {
            "event",
            "intent",
            "grounded",
            "generator",
            "ranking",
            "fallback_reason",
            "evidence_ms",
            "selection_ms",
            "numeric_check",
            "citations",
            "latency_ms",
        }
        assert entry["latency_ms"] >= 0


def test_failures_are_logged(monkeypatch, client, ask_log):
    def broken(*args, **kwargs):
        raise RuntimeError("index unreadable")

    monkeypatch.setattr(ask_router, "answer_question", broken)
    with pytest.raises(RuntimeError):
        client.post("/ask", json={"question": QUESTION})
    assert ask_log[-1]["event"] == "ask_failed"
    assert "question" not in ask_log[-1]


def test_browser_can_read_retry_after(monkeypatch, client):
    monkeypatch.setattr(ask_router, "visitor_limit", RateLimiter(0, 60))
    monkeypatch.setattr(ask_router, "total_limit", RateLimiter(1, 60))
    origin = {"Origin": "http://localhost:3000"}
    client.post("/ask", json={"question": QUESTION}, headers=origin)
    blocked = client.post("/ask", json={"question": QUESTION}, headers=origin)
    assert blocked.status_code == 429
    assert "retry-after" in blocked.headers["access-control-expose-headers"].lower()
