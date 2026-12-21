"""The language model client. ASI:One by default; any OpenAI-compatible chat endpoint works through LLM_BASE_URL."""
from __future__ import annotations

import json
import os
import re
from typing import Any, Protocol

import httpx


class LLMError(Exception):
    """The model could not be reached or returned something unusable. The message is safe to show."""


class _Unsupported(Exception):
    """The endpoint rejected an optional request setting."""


class LLM(Protocol):
    def complete(self, system: str, messages: list[dict[str, str]], *, json_mode: bool = False,
                 max_tokens: int = 1200, temperature: float = 0.3) -> str: ...


def parse_json(text: str) -> dict[str, Any]:
    """Reads a JSON object from a model reply, tolerating code fences and text around it."""
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.S)
    start, end = t.find("{"), t.rfind("}")
    if start < 0 or end <= start:
        raise LLMError("The model did not return JSON.")
    try:
        data = json.loads(t[start:end + 1])
    except json.JSONDecodeError as e:
        raise LLMError(f"The model returned invalid JSON: {e.msg}") from e
    if not isinstance(data, dict):
        raise LLMError("The model did not return a JSON object.")
    return data


def ask_json(llm: LLM, system: str, user: str, *, max_tokens: int = 2000, temperature: float = 0.2) -> dict:
    """One JSON answer from the model. If the first reply is not valid JSON it asks once more."""
    messages = [{"role": "user", "content": user}]
    try:
        return parse_json(llm.complete(system, messages, json_mode=True, max_tokens=max_tokens,
                                       temperature=temperature))
    except LLMError as first:
        if "JSON" not in str(first):
            raise
    messages.append({"role": "user", "content": "Your last reply was not valid JSON. Reply again with one valid "
                                                "JSON object only."})
    return parse_json(llm.complete(system, messages, json_mode=True, max_tokens=max_tokens, temperature=0.0))


class ChatClient:
    """OpenAI-compatible chat completions. Settings come from the environment at start-up."""

    def __init__(self, api_key: str | None = None, model: str | None = None, base_url: str | None = None,
                 timeout: float = 60.0):
        self.api_key = api_key if api_key is not None else (os.getenv("LLM_API_KEY") or os.getenv("ASI1_API_KEY", ""))
        self.model = model or os.getenv("LLM_MODEL") or os.getenv("ASI1_MODEL", "asi1")
        self.base_url = (base_url or os.getenv("LLM_BASE_URL") or os.getenv("ASI1_BASE_URL",
                                                                              "https://api.asi1.ai/v1")).rstrip("/")
        self.timeout = timeout
        # ASI:One reasons at length by default (often 15,000+ hidden tokens and about a minute for one analysis
        # request, sometimes using up the whole answer budget). "medium" answers in a few seconds. Set
        # ASI1_REASONING_EFFORT=high for the slow default, or leave it empty to send no setting at all.
        self.effort = os.getenv("ASI1_REASONING_EFFORT", "medium").strip().lower()

    @property
    def configured(self) -> bool:
        return bool(self.api_key)

    def complete(self, system, messages, *, json_mode=False, max_tokens=1200, temperature=0.3) -> str:
        if not self.api_key:
            raise LLMError("No model key is set (ASI1_API_KEY). See START_HERE.md, step 3.")
        sys_text = system + ("\n\nReply with one JSON object only, no other text." if json_mode else "")
        body = {"model": self.model, "messages": [{"role": "system", "content": sys_text}, *messages],
                "max_tokens": max_tokens, "temperature": temperature}
        content = ""
        for _ in range(2):  # the model occasionally returns nothing at all: ask once more before giving up
            if self.effort in ("low", "medium", "high"):
                try:
                    content = self._post({**body, "reasoning_effort": self.effort})
                except _Unsupported:  # an endpoint that does not know the setting: stop sending it
                    self.effort = ""
                    content = self._post(body)
            else:
                content = self._post(body)
            if content.strip():
                return content
        raise LLMError("The model returned an empty reply.")

    def _post(self, body: dict) -> str:
        try:
            r = httpx.post(f"{self.base_url}/chat/completions", json=body,
                           headers={"Authorization": f"Bearer {self.api_key}"}, timeout=self.timeout)
        except httpx.TimeoutException as e:
            raise LLMError("The model took too long to answer. Please try again.") from e
        except httpx.HTTPError as e:
            raise LLMError(f"Could not reach the model ({type(e).__name__}).") from e
        if r.status_code == 401:
            raise LLMError("The model rejected the API key (401). Check ASI1_API_KEY.")
        if r.status_code == 429:
            raise LLMError("The model's rate limit was reached (429). Please try again in a minute.")
        if r.status_code in (400, 422) and "reasoning_effort" in body:
            raise _Unsupported()
        if r.status_code >= 400:
            raise LLMError(f"The model returned HTTP {r.status_code}.")
        try:
            content = r.json()["choices"][0]["message"]["content"]
        except (KeyError, IndexError, ValueError, TypeError) as e:
            raise LLMError("The model returned an unexpected response.") from e
        return content if isinstance(content, str) else ""

