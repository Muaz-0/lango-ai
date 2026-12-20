"""What is really connected in this installation. Each line is derived from the configuration at the moment it is
asked for, so the agent never claims a connection that does not exist."""
from __future__ import annotations

from .research import live_provider


def status(llm) -> list[dict]:
    model_ready = bool(getattr(llm, "configured", True))
    search = live_provider()
    return [
        {"name": "Analysis model (ASI:One)", "icon": "✅" if model_ready else "❌",
         "state": "connected" if model_ready else "not configured",
         "note": "Used for call analysis, research reports, meeting briefs, practice customers and drafts."
                 if model_ready else "Set ASI1_API_KEY in .env. Without it only saved records can be shown."},
        {"name": "Public web research", "icon": "✅" if search.configured else "⚪",
         "state": f"connected through {search.name}" if search.configured else "not configured",
         "note": "Research reports for your own customers use live public pages, each with its address and date."
                 if search.configured else
                 "Set TAVILY_API_KEY in .env to research real companies. Until then I do no web research: the demo "
                 "uses simulated sources, and reports for your own customers contain no public facts."},
        {"name": "Call recordings and transcription", "icon": "⚪", "state": "not built in this version",
         "note": "I read text transcripts. I cannot receive or listen to audio. If you add `Recording: https://...` "
                 "to a transcript, I link to that address at the right time stamp, nothing more. Needs: a speech-to-"
                 "text provider key and file upload."},
        {"name": "Gmail", "icon": "⚪", "state": "not connected",
         "note": "I do not read your inbox and cannot send email. Follow-ups are saved as drafts for you to send. "
                 "Needs: a Google OAuth client with Gmail read and draft scopes."},
        {"name": "Google Calendar", "icon": "⚪", "state": "not connected",
         "note": "I do not read your calendar. Meetings are only the ones saved in the workspace. Needs: a Google "
                 "OAuth client with calendar read scope."},
        {"name": "Google Meet and Zoom", "icon": "⚪", "state": "not connected",
         "note": "I do not join or record live meetings. Paste the transcript afterwards. Needs: Meet or Zoom "
                 "OAuth apps with recording and transcript scopes."},
        {"name": "Phone system", "icon": "⚪", "state": "not connected",
         "note": "I do not receive call recordings from a phone system. Needs: your telephony provider's API key "
                 "and a webhook."},
    ]
