"""Audio to text, for calls that were recorded rather than transcribed.

One adapter: Groq's hosted Whisper (OpenAI-compatible `audio/transcriptions`), the same service the Lango app uses.
It is used only when GROQ_API_KEY is set. Whisper writes down the words with time stamps; it does not say who spoke,
so the result is a draft transcript whose speakers the person labels before it is analysed. Nothing is guessed.
"""
from __future__ import annotations

import os

import httpx

URL = "https://api.groq.com/openai/v1/audio/transcriptions"
MODEL = os.getenv("GROQ_WHISPER_MODEL", "whisper-large-v3-turbo")
MAX_BYTES = 25 * 1024 * 1024   # Groq's limit for a direct upload
NOT_CONFIGURED = "Audio transcription is not configured. You can still analyze pasted transcripts."
TYPES = {"audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav",
         "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/m4a": "m4a", "audio/aac": "m4a", "audio/webm": "webm",
         "audio/ogg": "ogg", "audio/flac": "flac", "video/mp4": "mp4", "video/webm": "webm"}


class TranscriptionError(Exception):
    pass


def configured() -> bool:
    return bool(os.getenv("GROQ_API_KEY", "").strip())


def check(data: bytes, mime: str) -> str:
    """The file extension for an allowed audio type, or a TranscriptionError saying what is wrong."""
    ext = TYPES.get((mime or "").split(";")[0].strip().lower())
    if not ext:
        raise TranscriptionError("That file type is not supported. Send MP3, WAV, M4A, WebM, OGG or FLAC audio.")
    if not data:
        raise TranscriptionError("The file is empty.")
    if len(data) > MAX_BYTES:
        raise TranscriptionError(f"The file is {len(data) / 1048576:.0f} MB. The limit is 25 MB: send a shorter "
                                 "recording or a compressed MP3.")
    return ext


def transcribe(data: bytes, mime: str, http=None) -> dict:
    """{"text", "segments": [{"start", "end", "text"}], "seconds", "model"} from Groq Whisper."""
    if not configured():
        raise TranscriptionError(NOT_CONFIGURED)
    ext = check(data, mime)
    http = http or httpx
    try:
        r = http.post(URL, headers={"Authorization": f"Bearer {os.environ['GROQ_API_KEY'].strip()}"},
                      files={"file": (f"call.{ext}", data, mime)},
                      data={"model": MODEL, "response_format": "verbose_json", "temperature": "0"}, timeout=120.0)
    except httpx.HTTPError as e:
        raise TranscriptionError("The transcription service could not be reached. Try again, or paste the "
                                 "transcript.") from e
    if r.status_code in (401, 403):
        raise TranscriptionError("The transcription service refused the key (GROQ_API_KEY).")
    if r.status_code == 413:
        raise TranscriptionError("The file is too large for the transcription service (25 MB).")
    if r.status_code >= 400:
        raise TranscriptionError(f"The transcription service failed (HTTP {r.status_code}). Nothing was saved.")
    body = r.json()
    segs = [{"start": float(s.get("start") or 0), "end": float(s.get("end") or 0), "text": str(s.get("text") or "").strip()}
            for s in body.get("segments") or [] if str(s.get("text") or "").strip()]
    if not segs and not str(body.get("text") or "").strip():
        raise TranscriptionError("No speech was found in that recording.")
    return {"text": str(body.get("text") or "").strip(), "segments": segs,
            "seconds": float(body.get("duration") or (segs[-1]["end"] if segs else 0)), "model": MODEL}


def _ts(sec: float) -> str:
    return f"{int(sec // 60):02d}:{int(sec % 60):02d}"


def draft_transcript(result: dict, department: str = "sales") -> str:
    """A transcript in Lango's format with `Speaker ?` on every line, for the person to label."""
    lines = [f"[{_ts(s['start'])}] Speaker ?: {s['text']}" for s in result["segments"]] or \
        [f"Speaker ?: {result['text']}"]
    return f"analyze {department}\nTranscript:\n" + "\n".join(lines)


LABEL_NOTE = ("The recording was transcribed, but transcription does not tell who spoke. Replace each `Speaker ?` "
              "with `Employee` or `Customer` (or their names), then send it to be analysed.")
