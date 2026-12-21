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


def read(resource_ids: list[str], download) -> tuple[str, dict | None, dict | None]:
    """(transcript text to handle, or ""), (a reply to send instead, or None) and (a transcribed recording to
    analyse, or None)."""
    def say(text: str) -> tuple[str, dict, None]:
        return "", {"text": text, "card": None, "buttons": []}, None

    if not resource_ids:
        return "", None, None
    try:
        mime, data = download(resource_ids[0])
    except Exception:
        return say("📎 I received a file but could not open it from chat storage. Paste the transcript as text "
                   "instead, or try again in a minute.")
    mime = mime.split(";")[0].strip().lower()
    if mime.startswith("text/") or mime in ("application/json",):
        try:
            text = data.decode("utf-8-sig").strip()
        except UnicodeDecodeError:
            return say("📎 That text file is not UTF-8, so I cannot read it. Paste the transcript instead.")
        if len(text) > MAX_TEXT:
            return say(f"📎 That transcript is {len(text):,} characters. The limit is {MAX_TEXT:,}.")
        return text, None, None
    if mime in transcribe.TYPES:
        if not transcribe.configured():
            return say("🎧 " + transcribe.NOT_CONFIGURED)
        try:
            return "", None, transcribe.transcribe(data, mime)
        except transcribe.TranscriptionError as e:
            return say(f"🎧 {e}")
    return say(f"📎 I can read call recordings and text transcripts, not {mime or 'this file type'}.")


def uploader(identity):
    """Sends a file to a chat partner: stores it in Agentverse storage under the agent's identity, lets only that
    recipient read it, and returns (asset id, uri) for a ResourceContent."""
    store = AgentStorage(identity=identity, storage_url=STORAGE_URL)

    def upload(name: str, mime: str, data: bytes, recipient: str) -> tuple[str, str]:
        asset_id = store.create_asset(name=name, content=data, mime_type=mime, lifetime_hours=24 * 7)
        store.set_permissions(asset_id=asset_id, agent_address=recipient, read=True, write=False)
        return asset_id, f"agent-storage://{STORAGE_URL}/{asset_id}"
    return upload
