"""Browser interface for the Lango Performance Coach. Same agent, same storage, no ASI:One login needed.

Run:  python web.py     then open http://localhost:8080
Each browser gets its own private workspace (a random cookie). Meant for demos and local use: put it behind your
own sign-in before exposing it to the internet.
"""
from __future__ import annotations

import base64
import json
import os
import secrets
import threading
import time
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:  # python-dotenv is optional here
    pass

from coach import oauth, transcribe
from coach.llm import ChatClient
from coach.service import CoachService
from coach.store import Store

ROOT = Path(__file__).parent
COOKIE = "lango_ws"
MAX_BODY = 200_000

service = CoachService(Store(os.getenv("COACH_DB_PATH", str(ROOT / "coach.db"))), ChatClient())
_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


def _lock(user: str) -> threading.Lock:
    with _locks_guard:
        return _locks.setdefault(user, threading.Lock())


class Handler(BaseHTTPRequestHandler):
    server_version = "LangoCoach/1.0"

    def log_message(self, fmt, *args):  # request lines only; never message content
        if os.getenv("WEB_LOG"):
            super().log_message(fmt, *args)

    # ----- helpers -----
    def _workspace(self) -> tuple[str, str | None]:
        """Returns (workspace token, Set-Cookie header if a new one was created)."""
        jar = SimpleCookie(self.headers.get("Cookie", ""))
        token = jar[COOKIE].value if COOKIE in jar else ""
        if len(token) == 32 and token.isalnum():
            return token, None
        token = secrets.token_hex(16)
        return token, f"{COOKIE}={token}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax"

    def _send(self, code: int, body: bytes, ctype: str, cookie: str | None = None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def _page(self, title: str, body: str, code: int = 200):
        """A small plain page for the Google sign-in steps. Text only: nothing from the request is echoed."""
        html = (f"<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
                f"<title>{title}</title><body style='font-family:system-ui;max-width:34rem;margin:4rem auto;"
                f"padding:0 1rem;line-height:1.5'><h1 style='font-size:1.4rem'>{title}</h1><p>{body}</p></body>")
        self._send(code, html.encode(), "text/html; charset=utf-8")

    def _upload(self, user: str, cookie: str | None):
        mime = self.headers.get("Content-Type", "").split(";")[0].strip().lower()
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > transcribe.MAX_BYTES:
            return self._json({"error": "Send a file of at most 25 MB."}, 413, cookie)
        data = self.rfile.read(n)
        with _lock(user):
            body, code = _upload_reply(user, mime, data)
        self._json(body, code, cookie)

    def _json(self, data: dict, code: int = 200, cookie: str | None = None):
        self._send(code, json.dumps(data).encode(), "application/json; charset=utf-8", cookie)

    def _body(self) -> dict:
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > MAX_BODY:
            return {}
        try:
            data = json.loads(self.rfile.read(n))
        except ValueError:
            return {}
        return data if isinstance(data, dict) else {}

    # ----- routes -----
    def do_GET(self):
        url = urlparse(self.path)
        token, cookie = self._workspace()
        user = "web:" + token
        if url.path == "/":
            self._send(200, (ROOT / "webui" / "index.html").read_bytes(), "text/html; charset=utf-8", cookie)
        elif url.path == "/api/session":
            with _lock(user):
                if not service.store.list_messages(user):  # first visit: the welcome is the first message
                    for r in service.welcome(user):
                        service.store.add_message(user, "agent", {"text": r["text"], "buttons": r["buttons"],
                                                                  "elapsed": None})
            self._json({"workspace": token[:6], "messages": service.store.list_messages(user),
                        **service.status(user)}, cookie=cookie)
        elif url.path == "/api/view":
            cmd = (parse_qs(url.query).get("cmd") or [""])[0]
            self._json({"replies": web_replies(user, service.view(user, cmd)), **service.status(user)}, cookie=cookie)
        elif url.path == "/connect/google":  # the single-use link Lango gave in the chat
            try:
                target = oauth.start(service.store, (parse_qs(url.query).get("t") or [""])[0])
            except oauth.OAuthError as e:
                return self._page("Link expired", str(e), 400)
            self.send_response(302)
            self.send_header("Location", target)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()
        elif url.path == "/oauth/google/callback":  # Google sends the person back here
            q = parse_qs(url.query)
            if q.get("error"):
                oauth.finish_cancelled(service.store, (q.get("state") or [""])[0])
                return self._page("Not connected", "Google Calendar was not connected. Nothing was stored. You can "
                                  "close this page.", 400)
            try:
                oauth.finish(service.store, (q.get("state") or [""])[0], (q.get("code") or [""])[0])
            except oauth.OAuthError as e:
                return self._page("Not connected", str(e), 400)
            self._page("Google Calendar connected", "You can close this page and go back to Lango. Try: "
                       "<b>Show my meetings this week</b>.")
        elif url.path.startswith("/api/file/"):
            f = service.store.get_record(user, "file", url.path.rsplit("/", 1)[1][:16])
            if not f or f["exp"] < time.time():
                return self._json({"error": "That file has expired."}, 404, cookie)
            self.send_response(200)
            data = base64.b64decode(f["data"])
            self.send_header("Content-Type", f["mime"])
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Content-Disposition", f'inline; filename="{f["name"]}"')
            self.send_header("Cache-Control", "private, max-age=3600")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(data)
        elif url.path.startswith("/api/upload/"):
            up = service.store.get_record(user, "upload", url.path.rsplit("/", 1)[1][:16])
            if not up or up["exp"] < time.time():
                return self._json({"error": "That upload has expired. Upload the file again."}, 404, cookie)
            self._json({k: v for k, v in up.items() if k != "exp"}, cookie=cookie)
        elif url.path == "/healthz":
            self._json({"ok": True})
        else:
            self._json({"error": "not found"}, 404)

    def do_POST(self):
        url = urlparse(self.path)
        token, cookie = self._workspace()
        user = "web:" + token
        if url.path == "/api/upload":
            return self._upload(user, cookie)
        if self.headers.get("Content-Type", "").split(";")[0].strip() != "application/json":
            return self._json({"error": "send JSON"}, 415)
        if url.path == "/api/message":
            text = str(self._body().get("text") or "").strip()
            if not text:
                return self._json({"error": "empty message"}, 400)
            started = time.monotonic()
            with _lock(user):
                service.store.add_message(user, "user", {"text": text[:30000]})
                try:
                    replies = service.handle(user, text)
                except Exception:  # keep the chat usable; do not echo internals
                    replies = [{"text": "Sorry, something went wrong on my side. Please try again.", "card": None,
                                "buttons": []}]
                elapsed = round(time.monotonic() - started, 1)
                replies = web_replies(user, replies)
                for i, r in enumerate(replies):
                    service.store.add_message(user, "agent", {"text": r["text"], "buttons": r["buttons"],
                                                              "files": r.get("files", []),
                                                              "elapsed": elapsed if i == len(replies) - 1 else None})
            self._json({"replies": replies, "elapsed": elapsed, **service.status(user)}, cookie=cookie)
        elif url.path == "/api/new-workspace":
            fresh = secrets.token_hex(16)
            self._json({"workspace": fresh[:6]},
                       cookie=f"{COOKIE}={fresh}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax")
        else:
            self._json({"error": "not found"}, 404)


UPLOAD_TTL = 30 * 60
FILE_TTL = 7 * 24 * 3600


def web_replies(user: str, replies: list[dict]) -> list[dict]:
    """Report files are kept for this browser for a week and replaced by links the page can show."""
    out = []
    for r in replies:
        files = []
        for f in r.get("files") or []:
            fid = "F-" + secrets.token_hex(6).upper()
            service.store.put_record(user, "file", fid, {"name": f["name"], "mime": f["mime"], "exp": time.time() + FILE_TTL,
                                                         "data": base64.b64encode(f["data"]).decode()})
            files.append({"name": f["name"], "mime": f["mime"], "url": f"/api/file/{fid}"})
        out.append({**{k: v for k, v in r.items() if k != "files"}, **({"files": files} if files else {})})
    return out


def _upload_reply(user: str, mime: str, data: bytes) -> tuple[dict, int]:
    """A transcript file is returned as text to send; audio is transcribed when a provider is configured. The result
    is kept under a short-lived id for this browser only."""
    up = {"id": "U-" + secrets.token_hex(4).upper(), "exp": time.time() + UPLOAD_TTL, "mime": mime, "bytes": len(data)}
    if mime in ("text/plain", "text/markdown", "text/csv") or mime.startswith("text/"):
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            return {"error": "The text file is not UTF-8."}, 400
        if len(text) > 30000:
            return {"error": "The transcript is longer than 30,000 characters."}, 413
        up.update(status="ready", kind="transcript", text=text.strip(),
                  note="Transcript loaded. Check it, then send it to be analysed.")
    else:
        try:
            transcribe.check(data, mime)
        except transcribe.TranscriptionError as e:
            return {"error": str(e)}, 415
        if not transcribe.configured():
            return {"error": transcribe.NOT_CONFIGURED, "configured": False}, 501
        started = time.monotonic()
        try:
            result = transcribe.transcribe(data, mime)
        except transcribe.TranscriptionError as e:
            return {"error": str(e)}, 502
        replies = web_replies(user, service.analyze_recording(user, result))
        for r in replies:
            service.store.add_message(user, "agent", {"text": r["text"], "buttons": r["buttons"],
                                                      "files": r.get("files", []), "elapsed": None})
        up.update(status="analysed", kind="audio", replies=replies, seconds=round(result["seconds"]),
                  took=round(time.monotonic() - started, 1))
    service.store.put_record(user, "upload", up["id"], up)
    return {k: v for k, v in up.items() if k != "exp"}, 200


def main():
    port = int(os.getenv("WEB_PORT", "8080"))
    host = os.getenv("WEB_HOST", "127.0.0.1")
    httpd = ThreadingHTTPServer((host, port), Handler)
    print(f"Lango Performance Coach is running at http://{host if host != '0.0.0.0' else 'localhost'}:{port}")
    if not service.llm.configured:
        print("ASI1_API_KEY is not set: pages open, but calls cannot be analysed. See START_HERE.md, step 3.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
