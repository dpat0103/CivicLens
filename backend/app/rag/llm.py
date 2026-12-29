"""Hosted evidence selection and its deterministic fallback."""

from __future__ import annotations

import logging
import os
from typing import Protocol

logger = logging.getLogger(__name__)


class LLMProvider(Protocol):
    name: str

    def generate(self, system: str, user: str) -> str: ...


class ExtractiveLLM:
    """Use the first verified findings in the application's evidence order."""

    name = "extractive"


DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5"
EFFORT_LEVELS = ("low", "medium", "high", "xhigh", "max")


class GenerationError(RuntimeError):
    """The model returned no usable answer. /ask falls back to extractive."""


class AnthropicLLM:
    """Claude through the official SDK.

    Evidence selection uses a small list of reviewed claims, so effort
    defaults to low: thinking stays on (current models do not turn it off)
    but is kept short. ``max_tokens`` leaves room for that thinking as well
    as the answer. A refusal or a truncated answer raises, and /ask then
    answers extractively rather than returning half a sentence.
    """

    name = "anthropic"
    MAX_TOKENS = 4096

    def __init__(self, api_key: str, model: str = DEFAULT_ANTHROPIC_MODEL, effort: str = "low", client=None):
        if not api_key and client is None:
            raise ValueError("AnthropicLLM requires ANTHROPIC_API_KEY")
        if effort not in EFFORT_LEVELS:
            raise ValueError(f"Unknown ANTHROPIC_EFFORT '{effort}'")
        self.model = model
        self.effort = effort
        if client is None:
            import anthropic

            # One retry inside a short timeout: a visitor is waiting, and
            # the extractive answer is a better outcome than a long hang.
            client = anthropic.Anthropic(api_key=api_key, timeout=20.0, max_retries=1)
        self.client = client

    def generate(self, system: str, user: str) -> str:
        response = self.client.beta.messages.create(
            model=self.model,
            max_tokens=self.MAX_TOKENS,
            system=system,
            messages=[{"role": "user", "content": user}],
            output_config={"effort": self.effort},
            # If the model declines, the API retries on its default
            # fallback model within the same call. Models without one run
            # alone, so this is safe for any ANTHROPIC_MODEL.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
        if response.stop_reason == "refusal":
            raise GenerationError(f"{response.model} declined to answer")
        if response.stop_reason == "max_tokens":
            raise GenerationError(f"{response.model} reached max_tokens")
        text = "\n".join(block.text for block in response.content if block.type == "text").strip()
        if not text:
            raise GenerationError(f"{response.model} returned no text")
        return text


def get_llm() -> LLMProvider | ExtractiveLLM:
    """Resolve the generator from LLM_PROVIDER.

    A configured provider with no key degrades to the extractive generator
    with a warning rather than failing every request: a missing secret on a
    deploy should cost answer quality, not the endpoint. An unknown provider
    name is a typo and still fails loudly.
    """
    provider = os.getenv("LLM_PROVIDER", "extractive").lower()
    if provider == "anthropic":
        key = os.getenv("ANTHROPIC_API_KEY", "")
        if not key:
            logger.warning("LLM_PROVIDER=anthropic but ANTHROPIC_API_KEY is unset; using extractive")
            return ExtractiveLLM()
        return AnthropicLLM(
            key,
            os.getenv("ANTHROPIC_MODEL") or DEFAULT_ANTHROPIC_MODEL,
            os.getenv("ANTHROPIC_EFFORT", "low").lower(),
        )
    if provider == "extractive":
        return ExtractiveLLM()
    raise ValueError(f"Unknown LLM_PROVIDER '{provider}'")
