"""Which generator answers /ask, and what happens when it fails (#15)."""

import pytest
from fastapi.testclient import TestClient

from app.database import get_db
from app.main import app
from app.rag import llm as llm_module
from app.rag.answer import answer_question
from app.rag.llm import DEFAULT_ANTHROPIC_MODEL, AnthropicLLM, ExtractiveLLM, GenerationError, get_llm

EXPLANATORY = "Tell me about housing in Montclair"


@pytest.fixture
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_default_is_extractive(monkeypatch):
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    assert isinstance(get_llm(), ExtractiveLLM)


def test_anthropic_selected_when_configured(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "anthropic")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setenv("ANTHROPIC_MODEL", "test-model")
    chosen = get_llm()
    assert isinstance(chosen, AnthropicLLM)
    assert chosen.model == "test-model"


def test_missing_key_degrades_to_extractive(monkeypatch, caplog):
    monkeypatch.setenv("LLM_PROVIDER", "anthropic")
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    assert isinstance(get_llm(), ExtractiveLLM)
    assert "ANTHROPIC_API_KEY is unset" in caplog.text


def test_unknown_provider_fails_loudly(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "anthropc")
    with pytest.raises(ValueError, match="anthropc"):
        get_llm()


def test_ask_endpoint_uses_the_configured_generator(monkeypatch, client):
    # The endpoint used to hard-code the extractive generator, so this
    # setting had no effect in production.
    monkeypatch.setenv("LLM_PROVIDER", "anthropic")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")

    def generate(self, system, user):
        context = user.split("CONTEXT:", 1)[1].split("QUESTION:", 1)[0]
        return context.strip().split(". ")[0] + "."

    monkeypatch.setattr(llm_module.AnthropicLLM, "generate", generate)
    body = client.post("/ask", json={"question": EXPLANATORY}).json()
    assert body["retrieval"]["generator"] == "anthropic"
    assert body["numeric_check"] == "passed"


def test_generator_failure_falls_back_instead_of_erroring(db):
    class DownLLM:
        name = "down"

        def generate(self, system, user):
            raise ConnectionError("provider unreachable")

    result = answer_question(db, EXPLANATORY, llm=DownLLM())
    assert result["grounded"] is True
    assert result["retrieval"]["generator"] == "extractive"
    assert result["answer"]


def _sdk_llm(reply: dict, sent: list, model: str = "claude-opus-5-5") -> AnthropicLLM:
    """The real SDK client, answering from a local transport instead of the API."""
    import json

    import anthropic
    import httpx2

    def handler(request):
        sent.append((request.headers, json.loads(request.content)))
        body = {
            "id": "msg_test",
            "type": "message",
            "role": "assistant",
            "model": model,
            "content": [],
            "stop_reason": "end_turn",
            "usage": {"input_tokens": 10, "output_tokens": 5},
            **reply,
        }
        return httpx2.Response(200, json=body)

    client = anthropic.Anthropic(
        api_key="test-key",
        max_retries=0,
        http_client=anthropic.DefaultHttpxClient(transport=httpx2.MockTransport(handler)),
    )
    return AnthropicLLM("test-key", model, client=client)


def test_sdk_request_and_answer():
    sent = []
    llm = _sdk_llm(
        {
            "content": [
                {"type": "thinking", "thinking": "", "signature": "sig"},
                {"type": "text", "text": "Rent rose."},
            ]
        },
        sent,
    )
    assert llm.generate("system rules", "CONTEXT: x QUESTION: y") == "Rent rose."

    headers, body = sent[0]
    assert "test-key" in headers.get("authorization", "") + headers.get("x-api-key", "")
    assert "server-side-fallback-2026-07-01" in headers["anthropic-beta"]
    assert body["model"] == "claude-opus-5-5"
    assert body["system"] == "system rules"
    assert body["messages"] == [{"role": "user", "content": "CONTEXT: x QUESTION: y"}]
    assert body["output_config"] == {"effort": "low"}
    assert body["fallbacks"] == "default"
    # Thinking counts against max_tokens, so the old 350 would cut answers off.
    assert body["max_tokens"] >= 2048
    assert "thinking" not in body and "temperature" not in body


@pytest.mark.parametrize(
    ("reply", "message"),
    [
        ({"stop_reason": "refusal", "content": []}, "declined"),
        ({"stop_reason": "max_tokens", "content": [{"type": "text", "text": "Rent rose by"}]}, "max_tokens"),
        ({"content": [{"type": "text", "text": "  "}]}, "no text"),
    ],
)
def test_unusable_replies_raise(reply, message):
    with pytest.raises(GenerationError, match=message):
        _sdk_llm(reply, []).generate("system", "user")


def test_refusal_falls_back_to_extractive(db):
    result = answer_question(db, EXPLANATORY, llm=_sdk_llm({"stop_reason": "refusal", "content": []}, []))
    assert result["retrieval"]["generator"] == "extractive"
    assert result["answer"]


def test_model_and_effort_come_from_the_environment(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "anthropic")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    monkeypatch.delenv("ANTHROPIC_MODEL", raising=False)
    monkeypatch.setenv("ANTHROPIC_EFFORT", "High")
    chosen = get_llm()
    assert chosen.model == DEFAULT_ANTHROPIC_MODEL
    assert chosen.effort == "high"

    monkeypatch.setenv("ANTHROPIC_EFFORT", "extreme")
    with pytest.raises(ValueError, match="extreme"):
        get_llm()
