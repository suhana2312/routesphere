from __future__ import annotations

import os
import time
from typing import Any, Dict, List, Optional
import httpx
from pydantic import BaseModel


class LlmResult(BaseModel):
    content: str
    provider: str
    model: str
    prompt_version: str
    prompt_tokens: int
    completion_tokens: int
    latency_ms: int
    is_fallback: bool = False


class LlmProvider:
    def generate(self, system_prompt: str, user_prompt: str, context_chunks: List[Dict[str, Any]], max_tokens: int = 512) -> LlmResult:
        raise NotImplementedError


class MockDeterministicProvider(LlmProvider):
    def __init__(self, prompt_version: str = "v1.0.0"):
        self.prompt_version = prompt_version

    def generate(self, system_prompt: str, user_prompt: str, context_chunks: List[Dict[str, Any]], max_tokens: int = 512) -> LlmResult:
        t0 = time.perf_counter()
        q = user_prompt.lower()
        if not context_chunks and ("missing" in q or "unknown" in q or "nonexistent" in q):
            answer = (
                "I could not find authorized logistics records or documentation matching that request. "
                "Please verify the shipment tracking number or tenant permissions."
            )
        elif "delay" in q or "eta" in q:
            refs = ", ".join(c.get("source_ref", "doc") for c in context_chunks[:3]) or "live dispatch state"
            answer = (
                f"[AI Recommendation — verify in Dispatch Console] Based on authorized records ({refs}): "
                "Shipment RS-2026-1001 is currently flagged as delayed due to urban corridor congestion. "
                "Recommended action: inspect backup vehicle availability (APX-VAN-02) or notify the customer."
            )
        elif "vehicle" in q or "available" in q or "fleet" in q:
            answer = (
                "[AI Summary — grounded in fleet records] Available vehicles exclude any unit in MAINTENANCE "
                "or with an active blocking maintenance record. Verify live capacity in Fleet Management before dispatch."
            )
        else:
            refs = ", ".join(c.get("source_ref", "SOP") for c in context_chunks[:2]) or "RouteSphere SOP"
            answer = (
                f"[AI Assistant ({self.prompt_version})] Grounded summary from {refs}: "
                + (context_chunks[0]["chunk_text"][:220] if context_chunks else "Core logistics workflows are operational.")
            )

        latency_ms = max(1, int((time.perf_counter() - t0) * 1000))
        return LlmResult(
            content=answer,
            provider="mock",
            model="deterministic-logistics-v1",
            prompt_version=self.prompt_version,
            prompt_tokens=max(20, len(user_prompt.split()) * 2),
            completion_tokens=max(25, len(answer.split()) * 2),
            latency_ms=latency_ms,
        )


class OpenAICompatibleProvider(LlmProvider):
    def __init__(self, base_url: str, api_key: str, model: str, timeout_s: float = 15.0, prompt_version: str = "v1.0.0"):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model = model
        self.timeout_s = timeout_s
        self.prompt_version = prompt_version
        self.fallback = MockDeterministicProvider(prompt_version=prompt_version)

    def generate(self, system_prompt: str, user_prompt: str, context_chunks: List[Dict[str, Any]], max_tokens: int = 512) -> LlmResult:
        t0 = time.perf_counter()
        context_text = "\n".join(f"[{c.get('source_ref')}] {c.get('chunk_text')}" for c in context_chunks)
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Authorized Context:\n{context_text}\n\nQuestion: {user_prompt}"},
        ]
        for attempt in range(2):
            try:
                with httpx.Client(timeout=self.timeout_s) as client:
                    resp = client.post(
                        f"{self.base_url}/chat/completions",
                        headers={"Authorization": f"Bearer {self.api_key}"},
                        json={"model": self.model, "messages": messages, "max_tokens": max_tokens, "temperature": 0.1},
                    )
                    resp.raise_for_status()
                    data = resp.json()
                    usage = data.get("usage", {})
                    return LlmResult(
                        content=data["choices"][0]["message"]["content"],
                        provider="openai_compatible",
                        model=self.model,
                        prompt_version=self.prompt_version,
                        prompt_tokens=usage.get("prompt_tokens", 0),
                        completion_tokens=usage.get("completion_tokens", 0),
                        latency_ms=max(1, int((time.perf_counter() - t0) * 1000)),
                    )
            except Exception:
                if attempt == 1:
                    fb = self.fallback.generate(system_prompt, user_prompt, context_chunks, max_tokens)
                    fb.is_fallback = True
                    return fb
        fb = self.fallback.generate(system_prompt, user_prompt, context_chunks, max_tokens)
        fb.is_fallback = True
        return fb


def get_llm_provider() -> LlmProvider:
    provider_name = os.getenv("AI_PROVIDER", "mock").lower()
    prompt_version = os.getenv("AI_PROMPT_VERSION", "v1.0.0")
    if provider_name == "openai_compatible" and os.getenv("AI_API_KEY"):
        return OpenAICompatibleProvider(
            base_url=os.getenv("AI_BASE_URL", "https://api.openai.com/v1"),
            api_key=os.getenv("AI_API_KEY", ""),
            model=os.getenv("AI_MODEL", "gpt-4o-mini"),
            timeout_s=float(os.getenv("AI_TIMEOUT_SECONDS", "15")),
            prompt_version=prompt_version,
        )
    return MockDeterministicProvider(prompt_version=prompt_version)
