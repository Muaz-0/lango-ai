"""Files sent in chat (Agent Chat Protocol `ResourceContent`).

ASI:One stores an attached file in Agentverse storage and sends its id; the agent downloads it with its own identity.
A text file is treated as a pasted transcript. An audio file is transcribed when a provider is configured and comes
back as a draft transcript to label; otherwise the person is told plainly that audio is not configured. Nothing is
analysed from a file the agent could not open.
"""
from __future__ import annotations

import base64
import os
from datetime import datetime, timedelta
from secrets import token_bytes

from uagents_core.storage import ExternalStorage, compute_attestation

from . import transcribe

STORAGE_URL = os.getenv("AGENTVERSE_URL", "https://agentverse.ai").rstrip("/") + "/v1/storage"
MAX_TEXT = 30000


class AgentStorage(ExternalStorage):
    """Agentverse storage signed by the agent. The attestation window starts five minutes back, so a computer whose
    clock runs a little fast is not refused (the same clock problem the mailbox had)."""

    def _make_attestation(self) -> str:
        return compute_attestation(identity=self.identity, validity_start=datetime.now() - timedelta(minutes=5),
                                   validity_secs=3600, nonce=token_bytes(32))


def download_with(identity):
    """A downloader for the agent: resource id -> (mime type, bytes)."""
    store = AgentStorage(identity=identity, storage_url=STORAGE_URL)

    def download(resource_id: str) -> tuple[str, bytes]:
        data = store.download(resource_id)
        return str(data.get("mime_type") or ""), base64.b64decode(data.get("contents") or "")
    return download


def read(resource_ids: list[str], download) -> tuple[str, dict | None]:
    """(transcript text to handle, or "") and (a reply to send instead, or None)."""
    def say(text: str) -> tuple[str, dict]:
        return "", {"text": text, "card": None, "buttons": []}

    if not resource_ids:
        return "", None
    try:
        mime, data = download(resource_ids[0])
    except Exception:
        return say("📎 I received a file but could not open it from chat storage. Paste the transcript as text "
                   "instead, or upload it in the browser workspace.")
    mime = mime.split(";")[0].strip().lower()
    if mime.startswith("text/") or mime in ("application/json",):
        try:
            text = data.decode("utf-8-sig").strip()
        except UnicodeDecodeError:
            return say("📎 That text file is not UTF-8, so I cannot read it. Paste the transcript instead.")
        if len(text) > MAX_TEXT:
            return say(f"📎 That transcript is {len(text):,} characters. The limit is {MAX_TEXT:,}.")
        return text, None
    if mime in transcribe.TYPES:
        if not transcribe.configured():
            return say("🎧 " + transcribe.NOT_CONFIGURED)
        try:
            result = transcribe.transcribe(data, mime)
        except transcribe.TranscriptionError as e:
            return say(f"🎧 {e}")
        return say(f"🎧 Transcribed {int(result['seconds'] // 60)} min {int(result['seconds'] % 60)} s of audio.\n\n"
                   f"{transcribe.LABEL_NOTE}\n\n```\n{transcribe.draft_transcript(result)[:MAX_TEXT - 500]}\n```")
    return say(f"📎 I can read text transcripts and (when configured) audio recordings, not {mime or 'this file type'}.")
