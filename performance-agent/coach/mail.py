"""Email: reading a customer's messages and sending a follow-up, through the same kind of adapter as the calendar.

- DemoMail: the demo's simulated emails; a "sent" email is recorded in the demo copy only and labelled simulated.
- Gmail: the workspace's own Gmail through the Gmail API v1, with the token from the Google connection.
- NoMail: says plainly that email is not connected.

Sending always follows a preview and the person's confirmation (workflows.Workflows), and is verified by reading the
sent message back.
"""
from __future__ import annotations

import base64
import re
from email.message import EmailMessage

import httpx

from . import customers as cust
from .store import Store

API = "https://gmail.googleapis.com/gmail/v1/users/me"


class MailError(Exception):
    pass


class MailNotConnected(MailError):
    pass


class Mailbox:
    name = "email"
    simulated = False

    def __init__(self, store: Store, ws: str):
        self.store, self.ws = store, ws

    def connected(self) -> bool:
        return True

    def search(self, query: str, limit: int = 5) -> list[dict]:
        raise NotImplementedError

    def send(self, to: str, subject: str, body: str) -> dict:
        raise NotImplementedError


class NoMail(Mailbox):
    name = "Gmail"

    def connected(self) -> bool:
        return False

    def _refuse(self, *_a, **_k):
        raise MailNotConnected("Email is not connected. Say `connect email` in your own workspace to connect Gmail.")

    search = send = _refuse


class DemoMail(Mailbox):
    name = "Demo inbox (simulated)"
    simulated = True

    def search(self, query: str, limit: int = 5) -> list[dict]:
        q = query.lower()
        out = []
        for c in cust.directory(self.store, self.ws):
            if q and q not in c["name"].lower() and q not in (c.get("email") or "").lower():
                continue
            for e in cust.emails_for(self.store, self.ws, c):
                out.append({"id": e.get("id", ""), "from": e.get("from") or c["name"],
                            "subject": e.get("subject") or e.get("thread", ""), "date": e.get("at", ""),
                            "snippet": (e.get("body") or "")[:160]})
        for s in self.store.list_records(self.ws, "sent_email"):
            if not q or q in s["to"].lower() or q in s.get("name", "").lower():
                out.append({"id": s["id"], "from": "You", "subject": s["subject"], "date": s["saved_at"],
                            "snippet": s["body"][:160]})
        return sorted(out, key=lambda m: m["date"], reverse=True)[:limit]

    def send(self, to: str, subject: str, body: str) -> dict:
        mid = f"S-{abs(hash((to, subject, body))) % 0xFFFF:04X}"
        self.store.put_record(self.ws, "sent_email", mid, {"to": to, "subject": subject, "body": body})
        saved = self.store.get_record(self.ws, "sent_email", mid)
        if not saved:
            raise MailError("The simulated send was not saved.")
        return {"id": mid, "to": to, "subject": subject}


class Gmail(Mailbox):
    name = "Gmail"

    def __init__(self, store: Store, ws: str, http=None):
        super().__init__(store, ws)
        from . import oauth
        self._oauth = oauth
        self._http = http or httpx

    def _call(self, method: str, path: str, **kw) -> dict:
        token = self._oauth.access_token(self.store, self.ws, http=self._http)
        try:
            r = self._http.request(method, f"{API}{path}", headers={"Authorization": f"Bearer {token}"},
                                   timeout=20.0, **kw)
        except httpx.HTTPError as e:
            raise MailError("Gmail could not be reached.") from e
        if r.status_code == 401:
            raise MailNotConnected("Gmail access has expired or was removed. Say `connect email` to connect again.")
        if r.status_code == 403:
            raise MailNotConnected("Gmail access was not granted. Say `connect email` and allow Gmail.")
        if r.status_code >= 400:
            raise MailError(f"Gmail refused the request (HTTP {r.status_code}).")
        return r.json() if r.content else {}

    def search(self, query: str, limit: int = 5) -> list[dict]:
        ids = self._call("GET", "/messages", params={"q": query, "maxResults": str(limit)}).get("messages") or []
        out = []
        for m in ids[:limit]:
            g = self._call("GET", f"/messages/{m['id']}", params={"format": "metadata",
                                                                  "metadataHeaders": ["From", "To", "Subject", "Date"]})
            h = {x["name"].lower(): x["value"] for x in (g.get("payload") or {}).get("headers", [])}
            out.append({"id": g["id"], "from": h.get("from", ""), "subject": h.get("subject", "(no subject)"),
                        "date": h.get("date", ""), "snippet": g.get("snippet", "")})
        return out

    def send(self, to: str, subject: str, body: str) -> dict:
        msg = EmailMessage()
        msg["To"], msg["Subject"] = to, subject
        msg.set_content(body)
        raw = base64.urlsafe_b64encode(msg.as_bytes()).decode()
        sent = self._call("POST", "/messages/send", json={"raw": raw})
        check = self._call("GET", f"/messages/{sent.get('id', '')}", params={"format": "minimal"})
        if "SENT" not in (check.get("labelIds") or []):
            raise MailError("Gmail did not confirm that the message was sent.")
        return {"id": sent["id"], "to": to, "subject": subject}


def provider_for(store: Store, ws: str) -> Mailbox:
    from . import demo, oauth
    if demo.is_demo(ws):
        return DemoMail(store, ws)
    if oauth.has(store, ws, "mail"):
        return Gmail(store, ws)
    return NoMail(store, ws)


EMAIL_RE = re.compile(r"^[\w.+-]+@[\w-]+(\.[\w-]+)+$")


def valid_address(addr: str) -> bool:
    return bool(EMAIL_RE.match(addr or ""))


