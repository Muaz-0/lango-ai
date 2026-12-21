"""Transcripts and recordings sent as files: the honest answers when audio is not configured, the Groq adapter
against a fake server, chat attachments, and the browser upload."""
import base64
import importlib
import json

import pytest

from coach import attachments, integrations, transcribe

TRANSCRIPT = "analyze sales\nEmployee: Riley\nCustomer: Kim\nTranscript:\nEmployee: Hi Kim.\nCustomer: Hi."


class _R:
    def __init__(self, code, data):
        self.status_code, self._d = code, data

    def json(self):
        return self._d


class FakeGroq:
    def __init__(self, code=200):
        self.code, self.sent = code, []

    def post(self, url, headers=None, files=None, data=None, timeout=None):
        self.sent.append((url, data, files["file"][0]))
        return _R(self.code, {"text": "Hi Kim. Hi.", "duration": 65.0,
                              "segments": [{"start": 0.0, "end": 2.0, "text": " Hi Kim."},
                                           {"start": 61.0, "end": 65.0, "text": " Hi."}]})


def test_audio_is_refused_honestly_without_a_key(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    assert not transcribe.configured()
    with pytest.raises(transcribe.TranscriptionError, match="Audio transcription is not configured. You can still "
                                                            "analyze pasted transcripts."):
        transcribe.transcribe(b"x", "audio/mpeg")
    text, answer, audio = attachments.read(["r1"], lambda _id: ("audio/mpeg", b"ID3"))
    assert not text and not audio
    assert "Audio transcription is not configured. You can still analyze pasted transcripts." in answer["text"]
    row = next(r for r in integrations.status(type("L", (), {"configured": True})()) if "transcription" in r["name"])
    assert row["state"] == "not configured" and "GROQ_API_KEY" in row["note"]


def test_groq_whisper_adapter_makes_a_draft_to_label(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    fake = FakeGroq()
    out = transcribe.transcribe(b"RIFF....", "audio/wav", http=fake)
    url, data, name = fake.sent[0]
    assert url.endswith("/openai/v1/audio/transcriptions") and data["response_format"] == "verbose_json"
    assert name == "call.wav" and out["seconds"] == 65.0 and len(out["segments"]) == 2
    draft = transcribe.draft_transcript(out)
    assert draft.splitlines()[:2] == ["analyze sales", "Transcript:"]
    assert "[00:00] Speaker ?: Hi Kim." in draft and "[01:01] Speaker ?: Hi." in draft   # who spoke is not guessed
    with pytest.raises(transcribe.TranscriptionError, match="refused the key"):
        transcribe.transcribe(b"x", "audio/wav", http=FakeGroq(401))
    with pytest.raises(transcribe.TranscriptionError, match="not supported"):
        transcribe.transcribe(b"x", "application/pdf", http=fake)
    with pytest.raises(transcribe.TranscriptionError, match="25 MB"):
        transcribe.check(b"0" * (transcribe.MAX_BYTES + 1), "audio/mpeg")


def test_chat_attachments(monkeypatch):
    text, answer, _ = attachments.read(["r1"], lambda _id: ("text/plain", TRANSCRIPT.encode()))
    assert text == TRANSCRIPT and answer is None                         # a transcript file is read like a paste

    def broken(_id):
        raise RuntimeError("401")
    text, answer, _ = attachments.read(["r1"], broken)
    assert not text and "could not open it" in answer["text"]
    text, answer, _ = attachments.read(["r1"], lambda _id: ("application/pdf", b"%PDF"))
    assert "not application/pdf" in answer["text"]
    monkeypatch.setenv("GROQ_API_KEY", "k")
    monkeypatch.setattr(transcribe, "httpx", FakeGroq())
    text, answer, audio = attachments.read(["r1"], lambda _id: ("audio/mpeg", b"ID3"))
    assert answer is None and audio["seconds"] == 65.0 and len(audio["segments"]) == 2


def test_agent_storage_attestation_tolerates_a_fast_clock():
    from uagents_core.identity import Identity
    s = attachments.AgentStorage(identity=Identity.generate(), storage_url="https://example.invalid")
    payload = base64.b64decode(s._make_attestation().split(":")[1])
    import struct
    import time
    start, end = struct.unpack(">QQ", payload[33:49])
    assert start <= time.time() - 290 and end - start == 3600


def test_browser_upload(monkeypatch, tmp_path):
    monkeypatch.setenv("COACH_DB_PATH", str(tmp_path / "w.db"))
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    web = importlib.import_module("web")
    body, code = web._upload_reply("web:x", "text/plain", TRANSCRIPT.encode())
    assert code == 200 and body["text"] == TRANSCRIPT and body["id"].startswith("U-") and "exp" not in body
    body, code = web._upload_reply("web:x", "audio/mpeg", b"ID3")   # no key: honest refusal
    assert code == 501 and body["error"] == transcribe.NOT_CONFIGURED
    body, code = web._upload_reply("web:x", "application/zip", b"PK")
    assert code == 415
    assert json.dumps(body)


RECORDING = {"text": "", "seconds": 95.0, "model": "whisper", "segments": [
    {"start": 0.0, "end": 4.0, "text": "Hi Kim, thanks for joining. I wanted to show you our new plan."},
    {"start": 5.0, "end": 9.0, "text": "Sure. Our main problem is that leads wait two days for a reply."},
    {"start": 10.0, "end": 14.0, "text": "Our platform has dashboards, automation and analytics."},
    {"start": 15.0, "end": 19.0, "text": "Okay, but does it fix the two-day wait?"},
    {"start": 20.0, "end": 24.0, "text": "I'll send you some information tomorrow."}]}


def test_a_recording_is_analysed_and_comes_back_as_a_short_reply_with_a_pdf(svc, llm):
    out = svc.analyze_recording("rec-user", RECORDING)
    assert "LABEL THE SPEAKERS" in llm.calls and "SCORE THE CALL" in llm.calls
    r = out[-1]
    assert r["text"].startswith("📞 **Kim · ") and "worked out by AI (high confidence)" in r["text"]
    assert len(r["text"]) < 1200 and [f["mime"] for f in r["files"]][-1] == "application/pdf"
    call = svc.store.list_calls("rec-user")[0]
    assert call["employee"] == "Riley" and call["turns"][0]["role"] == "employee" and call["turns"][1]["role"] == "customer"
    assert call["turns"][1]["text"].startswith("Sure. Our main problem")
    assert not svc.store.get_state("rec-user").get("speakers_note")      # the note is not carried to the next call


def test_a_recording_whose_speakers_are_unclear_is_not_guessed(svc, llm):
    llm.overrides["LABEL THE SPEAKERS"] = json.dumps({"speakers": ["employee"] * 5, "confidence": "low"})
    out = svc.analyze_recording("rec-user", RECORDING)
    assert "could not tell reliably who is speaking" in out[0]["text"] and "Speaker ?" in out[0]["text"]
    assert not svc.store.list_calls("rec-user")
