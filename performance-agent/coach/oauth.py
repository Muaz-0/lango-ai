"""Connecting a workspace's Google Calendar with OAuth 2.0 (authorization code flow with PKCE).

How a connection is made, and why it is safe:
1. In chat, `connect calendar` creates a single-use connect link for THIS workspace, valid 15 minutes.
2. The link opens the Lango web server (web.py), which swaps it for a fresh OAuth `state` and a PKCE verifier and
   sends the browser to Google. The state ties Google's answer to the workspace; it is used once and expires.
3. Google sends the browser back to /oauth/google/callback with a code. The code is exchanged for tokens there,
   server side, with the client secret and the PKCE verifier.
4. The tokens are encrypted with LANGO_TOKEN_KEY (Fernet) and stored for that workspace only. They are never shown in
   chat, never sent to the browser, and never used for another workspace.

Permissions asked for: calendar.events (read and change events) and calendar.freebusy (availability). Nothing else.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import secrets
import time
from urllib.parse import urlencode

import httpx

from .store import Store

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
CAL_SCOPES = ["https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.freebusy"]
# Read mail to and from customers; write drafts and send them (sending only after the person confirms).
MAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.compose"]
SCOPES = CAL_SCOPES + MAIL_SCOPES
LINK_TTL = 15 * 60
STATE_TTL = 10 * 60
SYSTEM = "_oauth"  # records that belong to no workspace: connect links and OAuth states


class OAuthError(Exception):
    """The connection could not be made. The message is safe to show."""


def _env(name: str) -> str:
    return os.getenv(name, "").strip()


def missing_config() -> list[str]:
    """What still has to be configured before anyone can connect Google Calendar."""
    out = [k for k in ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI", "LANGO_TOKEN_KEY") if not _env(k)]
    try:
        import cryptography  # noqa: F401
    except ImportError:
        out.append("the cryptography package (pip install -r requirements.txt)")
    return out


def public_url() -> str:
    return (_env("LANGO_PUBLIC_URL") or f"http://localhost:{_env('WEB_PORT') or '8080'}").rstrip("/")


def _fernet():
    from cryptography.fernet import Fernet, InvalidToken  # noqa: F401
    key = _env("LANGO_TOKEN_KEY")
    if not key:
        raise OAuthError("LANGO_TOKEN_KEY is not set, so tokens cannot be stored safely.")
    try:
        return Fernet(key.encode())
    except (ValueError, TypeError) as e:
        raise OAuthError("LANGO_TOKEN_KEY is not a valid key. Create one with: python scripts/new_token_key.py") from e


def has(store: Store, ws: str, service: str) -> bool:
    """Whether this workspace granted every scope one service needs ("calendar" or "mail")."""
    rec = store.get_record(ws, "oauth", "google")
    need = CAL_SCOPES if service == "calendar" else MAIL_SCOPES
    return bool(rec) and set(need) <= set((rec.get("scope") or "").split())


def is_connected(store: Store, ws: str) -> bool:
    return has(store, ws, "calendar")


def connection(store: Store, ws: str) -> dict | None:
    """Non-secret facts about the connection: when it was made and which permissions were granted."""
    r = store.get_record(ws, "oauth", "google")
    return {k: r.get(k) for k in ("connected_at", "scope", "last_ok")} if r else None


def connect_link(store: Store, ws: str) -> str:
    """A single-use link that starts the Google connection for this workspace."""
    missing = missing_config()
    if missing:
        raise OAuthError("Google Calendar cannot be connected yet: " + ", ".join(missing) + " is not configured.")
    token = secrets.token_urlsafe(32)
    store.put_record(SYSTEM, "link", token, {"ws": ws, "exp": time.time() + LINK_TTL})
    return f"{public_url()}/connect/google?t={token}"


def start(store: Store, link_token: str) -> str:
    """Turns a connect link into Google's consent URL. The link works once."""
    rec = store.get_record(SYSTEM, "link", link_token or "")
    store.delete_records(SYSTEM, "link", link_token or "")
    if not rec or rec["exp"] < time.time():
        raise OAuthError("This connect link has expired or was already used. Ask Lango for a new one: `connect calendar`.")
    state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(64)
    store.put_record(SYSTEM, "state", state, {"ws": rec["ws"], "exp": time.time() + STATE_TTL, "verifier": verifier})
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    return AUTH_URL + "?" + urlencode({
        "client_id": _env("GOOGLE_CLIENT_ID"), "redirect_uri": _env("GOOGLE_REDIRECT_URI"), "response_type": "code",
        "scope": " ".join(SCOPES), "access_type": "offline", "prompt": "consent", "include_granted_scopes": "true",
        "state": state, "code_challenge": challenge, "code_challenge_method": "S256"})


def finish(store: Store, state: str, code: str, http=None) -> str:
    """Google's answer: checks the state, exchanges the code, stores the encrypted tokens. Returns the workspace."""
    http = http or httpx
    rec = store.get_record(SYSTEM, "state", state or "")
    store.delete_records(SYSTEM, "state", state or "")
    if not rec or rec["exp"] < time.time():
        raise OAuthError("This sign-in request has expired or was not started by Lango. Start again: `connect calendar`.")
    if not code:
        raise OAuthError("Google did not grant access.")
    try:
        r = http.post(TOKEN_URL, data={"code": code, "client_id": _env("GOOGLE_CLIENT_ID"),
                                       "client_secret": _env("GOOGLE_CLIENT_SECRET"),
                                       "redirect_uri": _env("GOOGLE_REDIRECT_URI"), "grant_type": "authorization_code",
                                       "code_verifier": rec["verifier"]}, timeout=20.0)
    except httpx.HTTPError as e:
        raise OAuthError("Google could not be reached to finish the connection.") from e
    if r.status_code != 200:
        raise OAuthError(f"Google refused the connection (HTTP {r.status_code}).")
    tok = r.json()
    granted = set((tok.get("scope") or "").split())
    if not (set(CAL_SCOPES) <= granted or set(MAIL_SCOPES) <= granted):
        raise OAuthError("Neither calendar nor email access was fully granted. Start again and allow calendar "
                         "(events and availability) or Gmail (read, drafts and send), or both.")
    _save(store, rec["ws"], tok, connected=True)
    return rec["ws"]


def finish_cancelled(store: Store, state: str) -> None:
    """The person declined on Google's page: forget the pending request."""
    store.delete_records(SYSTEM, "state", state or "")


def _save(store: Store, ws: str, tok: dict, connected: bool = False) -> None:
    old = store.get_record(ws, "oauth", "google") or {}
    secret = {"access_token": tok["access_token"], "expires_at": time.time() + int(tok.get("expires_in", 3600)),
              "refresh_token": tok.get("refresh_token") or _secret(old).get("refresh_token")}
    store.put_record(ws, "oauth", "google", {
        "enc": _fernet().encrypt(json.dumps(secret).encode()).decode(), "scope": tok.get("scope") or old.get("scope"),
        "connected_at": old.get("connected_at") or time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime()),
        "last_ok": time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime())})


def _secret(rec: dict | None) -> dict:
    if not rec or not rec.get("enc"):
        return {}
    try:
        return json.loads(_fernet().decrypt(rec["enc"].encode()))
    except Exception as e:  # wrong key or damaged record: treat as not connected
        raise OAuthError("The stored Google connection cannot be read (was LANGO_TOKEN_KEY changed?). Connect again.") \
            from e


def access_token(store: Store, ws: str, http=None) -> str:
    """A valid access token for this workspace, refreshed when it is about to expire."""
    http = http or httpx
    from .calendar import NotConnectedError
    rec = store.get_record(ws, "oauth", "google")
    if not rec:
        raise NotConnectedError("Google Calendar is not connected. Say `connect calendar` to connect it.")
    s = _secret(rec)
    if s.get("expires_at", 0) - 60 > time.time():
        return s["access_token"]
    if not s.get("refresh_token"):
        store.delete_records(ws, "oauth", "google")
        raise NotConnectedError("The Google Calendar connection expired. Say `connect calendar` to connect again.")
    try:
        r = http.post(TOKEN_URL, data={"client_id": _env("GOOGLE_CLIENT_ID"), "client_secret": _env("GOOGLE_CLIENT_SECRET"),
                                       "refresh_token": s["refresh_token"], "grant_type": "refresh_token"}, timeout=20.0)
    except httpx.HTTPError as e:
        from .calendar import CalendarError
        raise CalendarError("Google could not be reached to refresh the calendar connection.") from e
    if r.status_code != 200:  # revoked or expired: the person has to connect again
        store.delete_records(ws, "oauth", "google")
        raise NotConnectedError("Google Calendar access was removed or expired. Say `connect calendar` to connect again.")
    _save(store, ws, r.json())
    return _secret(store.get_record(ws, "oauth", "google"))["access_token"]


def disconnect(store: Store, ws: str, http=None) -> bool:
    """Revokes the token at Google (where possible) and deletes it here. Returns whether Google confirmed."""
    http = http or httpx
    rec = store.get_record(ws, "oauth", "google")
    if not rec:
        return False
    revoked = False
    try:
        s = _secret(rec)
        token = s.get("refresh_token") or s.get("access_token")
        if token:
            r = http.post(REVOKE_URL, data={"token": token}, timeout=15.0)
            revoked = r.status_code == 200
    except Exception:
        revoked = False
    store.delete_records(ws, "oauth", "google")
    return revoked
