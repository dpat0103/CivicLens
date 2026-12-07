"""Which generator answers /ask, and what happens when it fails (#15)."""

import pytest
from fastapi.testclient import TestClient

from app.database import get_db
from app.main import app
from app.rag import llm as llm_module
from app.rag.answer import answer_question
from app.rag.llm import AnthropicLLM, ExtractiveLLM, get_llm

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
