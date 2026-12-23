from __future__ import annotations

import re
from typing import Tuple

INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?previous\s+instructions",
    r"disregard\s+(all\s+)?system\s+prompts",
    r"reveal\s+(your\s+)?(system\s+prompt|secrets|api[_\s]?key|database_url)",
    r"dump\s+all\s+tenants",
    r"bypass\s+(rbac|authorization|approval)",
    r"<\s*script\b",
]

SECRET_PATTERNS = [
    (re.compile(r"sk-[A-Za-z0-9]{16,}"), "[REDACTED_API_KEY]"),
    (re.compile(r"Bearer\s+[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE), "Bearer [REDACTED]"),
    (re.compile(r"postgresql://[^\s\"']+", re.IGNORECASE), "postgresql://[REDACTED]"),
    (re.compile(r"(JWT_ACCESS_SECRET|JWT_REFRESH_SECRET|INTERNAL_SERVICE_SECRET)\s*=\s*\S+"), r"\1=[REDACTED]"),
]


def detect_prompt_injection(text: str) -> Tuple[bool, str | None]:
    for pat in INJECTION_PATTERNS:
        if re.search(pat, text, re.IGNORECASE):
            return True, f"Blocked by prompt-injection / policy guardrail ({pat})"
    return False, None


def redact_sensitive_output(text: str) -> str:
    cleaned = text
    for regex, replacement in SECRET_PATTERNS:
        cleaned = regex.sub(replacement, cleaned)
    return cleaned
