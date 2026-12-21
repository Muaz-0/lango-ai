"""What is really connected in this installation, for this workspace. Each line is derived from the configuration
and the stored connection at the moment it is asked for, so the agent never claims a connection that does not exist.
"""
from __future__ import annotations

from . import demo, oauth, transcribe
from .research import live_provider


def status(llm, store=None, ws: str = "") -> list[dict]:
    model_ready = bool(getattr(llm, "configured", True))
    search = live_provider()
    rows = [
        {"name": "Analysis model (ASI:One)", "icon": "✅" if model_ready else "❌",
         "state": "connected" if model_ready else "not configured",
         "note": "Call analysis, meeting briefs, practice customers, research and drafts. Reads only what you send."
                 if model_ready else "Missing: ASI1_API_KEY. Without it only saved records can be shown."},
        {"name": "Call analysis (transcripts)", "icon": "✅" if model_ready else "❌",
         "state": "available" if model_ready else "needs the model",
         "note": "Paste a transcript, upload a .txt file in the browser workspace, or send a text file in chat."},
        {"name": "Role-play practice", "icon": "✅" if model_ready else "❌",
         "state": "available" if model_ready else "needs the model",
         "note": "A simulated customer built from your real customer's history."},
    ]
    if ws and demo.is_demo(ws):
        rows.append({"name": "Calendar", "icon": "🧪", "state": "simulated (demo)",
                     "note": "The demo uses a simulated calendar. Scheduling, moving and cancelling work on it after "
                             "your confirmation. `my workspace` then `connect calendar` for your real one."})
    elif store is not None and ws and oauth.is_connected(store, ws):
        info = oauth.connection(store, ws) or {}
        rows.append({"name": "Google Calendar", "icon": "✅", "state": f"connected since {info.get('connected_at')}",
                     "note": "Reads your events and free/busy times. Creates, moves or cancels an event only after you "
                             "confirm a preview; sends no invitations. `disconnect calendar` revokes access."})
    else:
        missing = oauth.missing_config()
        rows.append({"name": "Google Calendar", "icon": "⚪", "state": "not connected",
                     "note": "Google Calendar is not connected. " + (
                         f"Missing configuration: {', '.join(missing)} (docs/CALENDAR_SETUP.md)." if missing else
                         "Say `connect calendar` to connect it (read events and free/busy; changes only after you "
                         "confirm).")})
    rows += [
        {"name": "Audio transcription (Groq Whisper)", "icon": "✅" if transcribe.configured() else "⚪",
         "state": "configured" if transcribe.configured() else "not configured",
         "note": ("Upload MP3, WAV, M4A, WebM, OGG or FLAC (up to 25 MB) in the browser workspace or send it in chat. "
                  "Speakers are not identified automatically: you label them before analysis.")
         if transcribe.configured() else transcribe.NOT_CONFIGURED + " Missing: GROQ_API_KEY."},
        {"name": "Public web research", "icon": "✅" if search.configured else "⚪",
         "state": f"connected through {search.name}" if search.configured else "not configured",
         "note": "Live public pages, each with its address and date." if search.configured else
                 "Missing: TAVILY_API_KEY. Until then the demo uses simulated sources and your own customers get "
                 "no public facts."},
        _mail_row(store, ws),
        {"name": "Reminders", "icon": "✅", "state": "Lango tasks only",
         "note": "Tasks with due dates inside Lango. No notifications are sent anywhere."},
        {"name": "Meet, Zoom, phone systems", "icon": "⚪", "state": "not connected",
         "note": "I do not join or record meetings or calls. Send the transcript or recording afterwards."},
    ]
    return rows


def _mail_row(store, ws: str) -> dict:
    if ws and demo.is_demo(ws):
        return {"name": "Email", "icon": "🧪", "state": "simulated inbox (demo)",
                "note": "Read a customer's emails and send a follow-up after you confirm; sends are simulated."}
    if store is not None and ws and oauth.has(store, ws, "mail"):
        return {"name": "Gmail", "icon": "✅", "state": "connected",
                "note": "Reads emails with your customers. Sends a follow-up only after you confirm a preview."}
    missing = oauth.missing_config()
    return {"name": "Gmail", "icon": "⚪", "state": "not connected",
            "note": "Email is not connected. " + (f"Missing configuration: {', '.join(missing)}." if missing else
                                                  "Say `connect email`.") + " Follow-ups stay drafts until then."}
