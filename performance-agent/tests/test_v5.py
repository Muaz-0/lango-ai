"""V5: the action engine, the daily brief, meetings with previews and confirmation, customer memory, Google Calendar
(against a fake Google server: no real account is touched) and the honesty rules for what is not connected."""
import json
import re
import time
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from conftest import said

from coach import calendar as cal
from coach import customers as cust
from coach import demo, engine, oauth
from coach.when import parse, zone

J = "v5-judge"
D = demo.workspace(J)
OWN = "v5-own"


def _confirm(out):
    m = re.search(r"\((A-[0-9A-F]{4})\)", out[-1]["text"])
    assert m and out[-1]["card"] == "Needs your approval", said(out)
    return m.group(1)


# ---------- the demo calendar: view, availability, schedule, move, cancel ----------

def test_meetings_and_availability_come_from_the_calendar(svc, llm):
    svc.handle(J, "hi")
    text = said(svc.handle(J, "Show my meetings this week"))
    assert "DEMO DATA — SIMULATED" in text and "Delivery update call" in text and "Proposal discussion" in text
    assert "Discovery call" not in text                                  # past meetings are not listed as upcoming
    past = said(svc.handle(J, "Show my past meetings"))
    assert "Discovery call" in past and "Pricing follow-up" in past
    jordan = said(svc.handle(J, "Show my meetings with Jordan"))
    assert "Proposal discussion" in jordan and "Delivery update call" not in jordan
    free = said(svc.handle(J, "When am I free tomorrow?"))
    assert "## Free 30-minute slots" in free and "Checked against Demo calendar" in free
    assert not llm.calls


def test_schedule_previews_then_creates_verifies_and_saves(svc, llm):
    svc.handle(J, "hi")
    ask = svc.handle(J, "Schedule a meeting with Jordan tomorrow afternoon")
    assert ask[0]["card"] == "Choose a time" and ask[0]["buttons"][0]["send"].startswith("Schedule a meeting with Jordan Lee on ")
    before = len(svc.store.list_records(D, "meeting"))
    out = svc.handle(J, ask[0]["buttons"][0]["send"])
    pid = _confirm(out)
    assert "Nothing has changed yet" in out[-1]["text"] and len(svc.store.list_records(D, "meeting")) == before
    done = said(svc.handle(J, f"confirm {pid}"))
    assert "Scheduled and verified" in done and "DEMO DATA" in done
    assert len(svc.store.list_records(D, "meeting")) == before + 1
    refs = svc.store.list_records(D, "event_ref")
    assert refs and refs[0]["customer"] == "jordan lee" and refs[0]["action"] == "created"
    again = said(svc.handle(J, f"confirm {pid}"))                         # a repeated confirmation does nothing
    assert "Nothing is waiting" in again and len(svc.store.list_records(D, "meeting")) == before + 1
    assert "Follow-up with Jordan Lee" in said(svc.handle(J, "What happened with Jordan?"))


def test_schedule_refuses_a_busy_time_and_offers_free_ones(svc, llm):
    svc.handle(J, "hi")
    m1 = next(m for m in svc.store.list_records(D, "meeting") if m["id"] == "M-1")
    at = datetime.fromisoformat(m1["at"])
    out = svc.handle(J, f"Schedule a meeting with Alex on {at.date().isoformat()} at {at.strftime('%H:%M')}")
    assert "You are busy" in out[0]["text"] and not svc.store.get_state(D).get("proposal")


def test_move_and_cancel_need_confirmation_and_are_verified(svc, llm):
    svc.handle(J, "hi")
    target = (cust.now() + timedelta(days=7)).date()
    while target.weekday() >= 5:
        target += timedelta(days=1)
    out = svc.handle(J, f"Move my meeting with Alex to {target.isoformat()} at 14:00")
    pid = _confirm(out)
    m2 = next(m for m in svc.store.list_records(D, "meeting") if m["id"] == "M-2")
    assert not m2["at"].startswith(target.isoformat())                    # unchanged until confirmed
    assert "Moved and verified" in said(svc.handle(J, f"confirm {pid}"))
    m2 = next(m for m in svc.store.list_records(D, "meeting") if m["id"] == "M-2")
    assert m2["at"].startswith(f"{target.isoformat()}T14:00")
    out = svc.handle(J, "Cancel my meeting with Sarah")
    pid = _confirm(out)
    assert "Nothing was changed" in said(svc.handle(J, f"cancel {pid}"))
    m0 = next(m for m in svc.store.list_records(D, "meeting") if m["id"] == "M-0")
    assert m0["status"] != "cancelled"
    pid = _confirm(svc.handle(J, "Cancel my meeting with Sarah"))
    assert "Cancelled in Demo calendar" in said(svc.handle(J, "yes"))
    assert next(m for m in svc.store.list_records(D, "meeting") if m["id"] == "M-0")["status"] == "cancelled"
    assert "Delivery update call" not in said(svc.handle(J, "Show my meetings this week"))


def test_an_approval_expires(svc, llm, monkeypatch):
    svc.handle(J, "hi")
    pid = _confirm(svc.handle(J, "Cancel my meeting with Sarah"))
    later = cust.now() + timedelta(minutes=31)
    monkeypatch.setenv("LANGO_NOW", later.isoformat())
    assert "expired" in said(svc.handle(J, f"confirm {pid}"))
    assert next(m for m in svc.store.list_records(D, "meeting") if m["id"] == "M-0")["status"] != "cancelled"


def test_ambiguous_meeting_asks_which_one(svc, llm):
    svc.handle(J, "hi")
    pid = _confirm(svc.handle(J, svc.handle(J, "Schedule a meeting with Jordan tomorrow")[0]["buttons"][0]["send"]))
    svc.handle(J, f"confirm {pid}")
    out = svc.handle(J, "Cancel my meeting with Jordan")
    assert out[0]["text"] == "Which meeting?" and len(out[0]["buttons"]) >= 2
    assert all(b["send"].startswith("Cancel event ") for b in out[0]["buttons"] if b["send"] != "menu")


# ---------- the daily brief and the engine ----------

def test_compound_request_runs_each_step_and_reports(svc, llm):
    svc.handle(J, "hi")
    out = svc.handle(J, "What happened with Jordan and then schedule a follow-up with him tomorrow")
    text = said(out)
    assert "## Jordan Lee" in text and "Pick a time for Follow-up with Jordan Lee" in text
    assert "**Done: 2 of 2 steps.**" in text
    runs = svc.store.list_records(D, "action_run")
    assert runs and len(runs[0]["steps"]) == 2 and all(s["ok"] for s in runs[0]["steps"])


def test_a_compound_step_waiting_for_approval_stops_the_rest(svc, llm):
    svc.handle(J, "hi")
    out = svc.handle(J, "Cancel my meeting with Sarah and show my meetings this week")
    text = said(out)
    assert "Needs your approval" in [r.get("card") for r in out] and "waiting: confirm the change above first" in text


def test_the_planner_can_only_use_registered_tools(svc, llm):
    svc.handle(J, "hi")
    llm.overrides["PLAN THE ACTIONS"] = json.dumps({"steps": [
        {"tool": "run_python", "details": "import os"},                 # not a tool: dropped
        {"tool": "timeline", "customer": "Jordan Lee"},
        {"tool": "note", "customer": "Jordan Lee", "details": ""},        # missing required input: dropped
        {"tool": "promises", "customer": "Jordan Lee"}]})
    out = svc.handle(J, "hey could you remind me what's been going on with jordan lately, and his promises")
    text = said(out)
    assert "## Jordan Lee" in text and "## Promises with Jordan Lee" in text and "run_python" not in text
    assert "**Done: 2 of 2 steps.**" in text
    assert engine.as_command({"tool": "schedule"}) is None               # required customer is missing
    assert engine.as_command({"tool": "schedule", "customer": "Alex", "when": "Friday"}) == \
        "schedule a meeting with Alex Friday"


def test_planner_never_schedules_without_a_preview(svc, llm):
    svc.handle(J, "hi")
    llm.overrides["PLAN THE ACTIONS"] = json.dumps({"steps": [
        {"tool": "schedule", "customer": "Alex Morgan", "when": "tomorrow at 10:00"}]})
    before = len(svc.store.list_records(D, "meeting"))
    out = svc.handle(J, "get alex on the books tmrw morning pls")
    assert out[-1]["card"] == "Needs your approval" and len(svc.store.list_records(D, "meeting")) == before


def test_customer_memory_timeline_promises_notes_and_tasks(svc, llm):
    svc.handle(J, "hi")
    t = said(svc.handle(J, "What happened with Jordan?"))
    for part in ("## Jordan Lee", "Next meeting:", "Open promises:", "### Timeline (newest first)", "(C-1A0"):
        assert part in t
    assert "Sarah Miller" not in t                                       # only Jordan's records
    p = said(svc.handle(J, "What did I promise Jordan?"))
    assert "### What you promised" in p and "What Jordan promised" in p and "QuickTill quote" in p
    n = said(svc.handle(J, "Note for Jordan: prefers calls after 2 PM"))
    assert "Saved note" in n and "prefers calls after 2 PM" in said(svc.handle(J, "What happened with Jordan?"))
    k = said(svc.handle(J, "Add a task: send Alex the StockRoot guide by Friday"))
    tid = re.search(r"(T-[0-9A-F]{4})", k).group(1)
    task = next(x for x in svc.store.list_tasks(D) if x["id"] == tid)
    assert task["customer"] == "alex morgan" and task["due"] and "no notification will be sent" in k
    assert not llm.calls


# ---------- honesty: own workspace without a calendar ----------

def test_own_workspace_never_invents_meetings(svc, llm):
    svc.handle(OWN, "hi")
    svc.handle(OWN, "my workspace")
    for ask in ("Show my meetings this week", "When am I free tomorrow?", "my day"):
        text = said(svc.handle(OWN, ask))
        assert "Google Calendar is not connected." in text, ask
        assert "Delivery update call" not in text and "Proposal discussion" not in text
    out = said(svc.handle(OWN, "connect calendar"))
    assert "GOOGLE_CLIENT_ID" in out and "docs/CALENDAR_SETUP.md" in out   # says exactly what is missing


def test_demo_changes_never_reach_the_own_workspace(svc, llm):
    svc.handle(J, "hi")
    pid = _confirm(svc.handle(J, "Cancel my meeting with Sarah"))
    svc.handle(J, f"confirm {pid}")
    assert not svc.store.list_records(J, "meeting") and not svc.store.list_records(J, "event_ref")


# ---------- Google Calendar through OAuth, against a fake Google ----------

class _Resp:
    def __init__(self, code, data=None):
        self.status_code, self._data = code, data
        self.content = b"" if data is None else json.dumps(data).encode()

    def json(self):
        return self._data


class FakeGoogle:
    """Just enough of Google's token endpoint and Calendar API v3 to check what Lango sends and verifies."""
    HTTPError = httpx.HTTPError

    def __init__(self):
        self.events, self.calls, self.revoked = {}, [], []
        self.mail = {"m0": {"id": "m0", "from": "kim@acme.example", "subject": "Question about pricing",
                            "labelIds": ["INBOX"], "body": "Can you send the price list?"}}
        self.refresh_ok = True

    def gmail(self, method, path, params, body):
        import base64 as b64
        from email import message_from_bytes
        self.calls.append(("gmail", method, path))
        if path == "/messages" and method == "GET":
            hits = [m for m in self.mail.values() if params["q"].split(":")[-1].split(" ")[0].strip('"') in str(m)]
            return _Resp(200, {"messages": [{"id": m["id"]} for m in hits]})
        if path == "/messages/send":
            msg = message_from_bytes(b64.urlsafe_b64decode(body["raw"]))
            mid = f"m{len(self.mail) + 1}"
            self.mail[mid] = {"id": mid, "to": msg["To"], "subject": msg["Subject"], "labelIds": ["SENT"],
                              "body": msg.get_payload()}
            return _Resp(200, {"id": mid, "threadId": "t1", "labelIds": ["SENT"]})
        m = self.mail.get(path.rsplit("/", 1)[1])
        if not m:
            return _Resp(404, {})
        return _Resp(200, {"id": m["id"], "labelIds": m["labelIds"], "snippet": m.get("body", "")[:50],
                           "payload": {"headers": [{"name": "From", "value": m.get("from", "me")},
                                                   {"name": "Subject", "value": m["subject"]},
                                                   {"name": "Date", "value": "Mon, 21 Dec 2026 10:00:00 +0000"}]}})

    def post(self, url, data=None, timeout=None, **kw):
        if url == oauth.TOKEN_URL:
            self.calls.append(("token", data.get("grant_type")))
            if data["grant_type"] == "authorization_code":
                assert data["code_verifier"] and data["code"] == "good-code"
                return _Resp(200, {"access_token": "at-1", "refresh_token": "rt-1", "expires_in": 3600,
                                   "scope": " ".join(oauth.SCOPES)})
            return _Resp(200, {"access_token": "at-2", "expires_in": 3600}) if self.refresh_ok else _Resp(400, {})
        if url == oauth.REVOKE_URL:
            self.revoked.append(data["token"])
            return _Resp(200, {})
        return self.request("POST", url, **kw)

    def request(self, method, url, headers=None, params=None, json=None, timeout=None):
        assert headers["Authorization"].startswith("Bearer at-")
        if "gmail.googleapis.com" in url:
            return self.gmail(method, url.split("/users/me", 1)[1], params or {}, json)
        path = url.split("/calendar/v3", 1)[1]
        self.calls.append((method, path, dict(params or {})))
        if path == "/freeBusy":
            lo, hi = json["timeMin"], json["timeMax"]
            busy = [{"start": e["start"]["dateTime"], "end": e["end"]["dateTime"]} for e in self.events.values()
                    if e["status"] != "cancelled" and e["start"]["dateTime"] < hi and e["end"]["dateTime"] > lo]
            return _Resp(200, {"calendars": {"primary": {"busy": busy}}})
        if path == "/calendars/primary/events" and method == "GET":
            items = sorted((e for e in self.events.values() if e["start"]["dateTime"] < params["timeMax"]
                            and e["end"]["dateTime"] > params["timeMin"]), key=lambda e: e["start"]["dateTime"])
            return _Resp(200, {"items": items})
        if path == "/calendars/primary/events" and method == "POST":
            assert params["sendUpdates"] == "none"
            if json["id"] in self.events:
                return _Resp(409, {})
            self.events[json["id"]] = {**json, "status": "confirmed"}
            return _Resp(200, self.events[json["id"]])
        eid = path.rsplit("/", 1)[1]
        ev = self.events.get(eid)
        if not ev or (method == "GET" and ev["status"] == "cancelled"):
            return _Resp(404, {})
        if method == "GET":
            return _Resp(200, ev)
        if method == "PATCH":
            ev.update(json)
            return _Resp(200, ev)
        if method == "DELETE":
            ev["status"] = "cancelled"
            return _Resp(204)
        raise AssertionError(method)


def _utc(dt):
    return dt.astimezone(timezone.utc).isoformat()


@pytest.fixture
def google(monkeypatch):
    from cryptography.fernet import Fernet
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "client-id.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "test-secret")
    monkeypatch.setenv("GOOGLE_REDIRECT_URI", "http://localhost:8080/oauth/google/callback")
    monkeypatch.setenv("LANGO_TOKEN_KEY", Fernet.generate_key().decode())
    fake = FakeGoogle()
    monkeypatch.setattr(oauth, "httpx", fake)
    monkeypatch.setattr(cal, "httpx", fake)
    from coach import mail
    monkeypatch.setattr(mail, "httpx", fake)
    return fake


def _connect(svc, google, user=OWN):
    svc.handle(user, "hi")
    svc.handle(user, "my workspace")
    link = re.search(r"(http://\S+/connect/google\?t=\S+)", said(svc.handle(user, "connect calendar"))).group(1)
    consent = oauth.start(svc.store, link.split("t=", 1)[1])
    q = dict(x.split("=", 1) for x in consent.split("?", 1)[1].split("&"))
    assert q["code_challenge_method"] == "S256" and q["access_type"] == "offline" and "state" in q
    assert "calendar.events" in consent and "calendar.freebusy" in consent and "calendar.readonly" not in consent
    with pytest.raises(oauth.OAuthError):                                # a link works once
        oauth.start(svc.store, link.split("t=", 1)[1])
    assert oauth.finish(svc.store, q["state"], "good-code") == user
    with pytest.raises(oauth.OAuthError):                                # and so does a state
        oauth.finish(svc.store, q["state"], "good-code")


def test_oauth_tokens_are_encrypted_per_workspace(svc, google):
    _connect(svc, google)
    rec = svc.store.get_record(OWN, "oauth", "google")
    assert "rt-1" not in json.dumps(rec) and "at-1" not in json.dumps(rec)   # encrypted at rest
    assert oauth.is_connected(svc.store, OWN) and not oauth.is_connected(svc.store, "someone-else")
    with pytest.raises(oauth.OAuthError):
        oauth.finish(svc.store, "forged-state", "good-code")


def test_google_calendar_read_schedule_move_cancel_and_disconnect(svc, llm, google):
    _connect(svc, google)
    tz = zone("UTC")
    day = (cust.now() + timedelta(days=1)).date()
    while day.weekday() >= 5:
        day += timedelta(days=1)
    s = datetime.combine(day, datetime.min.time(), tz) + timedelta(hours=10)
    google.events["ext1"] = {"id": "ext1", "summary": "Board review", "status": "confirmed",
                             "start": {"dateTime": _utc(s)}, "end": {"dateTime": _utc(s + timedelta(hours=1))}}
    text = said(svc.handle(OWN, "Show my meetings this week"))
    assert "Board review" in text and "From Google Calendar." in text and "SIMULATED" not in text
    busy = said(svc.handle(OWN, f"Schedule a meeting with Board on {day.isoformat()} at 10:30"))
    assert "no customer saved" in busy.lower() or "With which customer" in busy or "busy" in busy
    # a customer to schedule with comes from an analysed call
    from conftest import SALES_1
    svc.handle(OWN, SALES_1)
    who = cust.directory(svc.store, OWN)[0]
    out = svc.handle(OWN, f"Schedule a meeting with {who['name']} on {day.isoformat()} at 10:30")
    assert "You are busy" in out[0]["text"]                              # checked with Google's free/busy
    pid = _confirm(svc.handle(OWN, f"Schedule a meeting with {who['name']} on {day.isoformat()} at 14:00"))
    assert not [e for e in google.events if e.startswith("lango")]       # nothing created before confirming
    done = said(svc.handle(OWN, f"confirm {pid}"))
    assert "Scheduled and verified in Google Calendar" in done
    made = [e for e in google.events.values() if e["id"].startswith("lango")]
    assert len(made) == 1 and re.fullmatch(r"[0-9a-v]{5,1024}", made[0]["id"])
    # the same approval run twice makes one event (client-chosen id + 409)
    again = cal.GoogleCalendar(svc.store, OWN).create(cal.Event(id="", title="x", start=s, end=s), key=pid)
    assert again.id == made[0]["id"] and len([e for e in google.events if e.startswith("lango")]) == 1
    pid = _confirm(svc.handle(OWN, f"Move event {made[0]['id']} to {day.isoformat()} at 15:00"))
    assert "Moved and verified in Google Calendar" in said(svc.handle(OWN, f"confirm {pid}"))
    assert google.events[made[0]["id"]]["start"]["dateTime"].startswith(f"{day.isoformat()}T15:00")
    pid = _confirm(svc.handle(OWN, f"Cancel event {made[0]['id']}"))
    assert "Cancelled in Google Calendar" in said(svc.handle(OWN, f"confirm {pid}"))
    assert google.events[made[0]["id"]]["status"] == "cancelled"
    assert all(c[2].get("sendUpdates", "none") == "none" for c in google.calls if len(c) == 3 and c[0] != "GET")
    pid = _confirm(svc.handle(OWN, "disconnect calendar"))
    assert "revoked" in said(svc.handle(OWN, f"confirm {pid}")) and google.revoked == ["rt-1"]
    assert not oauth.is_connected(svc.store, OWN)
    assert "Google Calendar is not connected." in said(svc.handle(OWN, "Show my meetings this week"))


def test_expired_access_is_refreshed_and_a_revoked_one_asks_to_reconnect(svc, llm, google):
    _connect(svc, google)
    rec = svc.store.get_record(OWN, "oauth", "google")
    secret = oauth._secret(rec)
    secret["expires_at"] = time.time() - 10
    svc.store.put_record(OWN, "oauth", "google", {**rec, "enc": oauth._fernet().encrypt(json.dumps(secret).encode()).decode()})
    assert oauth.access_token(svc.store, OWN) == "at-2" and ("token", "refresh_token") in google.calls
    rec = svc.store.get_record(OWN, "oauth", "google")
    secret = oauth._secret(rec)
    secret["expires_at"] = time.time() - 10
    svc.store.put_record(OWN, "oauth", "google", {**rec, "enc": oauth._fernet().encrypt(json.dumps(secret).encode()).decode()})
    google.refresh_ok = False
    text = said(svc.handle(OWN, "Show my meetings this week"))
    assert "connect calendar" in text and not oauth.is_connected(svc.store, OWN)


def test_dates_are_understood():
    now = datetime(2026, 12, 21, 9, 0, tzinfo=zone("UTC"))
    w = parse("next Tuesday afternoon", now)
    assert w.day.isoformat() == "2026-12-22" and w.part == "afternoon"
    w = parse("Friday at 2 PM for 45 minutes", now)
    assert w.day.isoformat() == "2026-12-25" and w.at.hour == 14 and w.minutes == 45


def test_meeting_prep_uses_the_real_calendar_event(svc, llm, google):
    _connect(svc, google)
    from conftest import SALES_1
    svc.handle(OWN, SALES_1)
    who = cust.directory(svc.store, OWN)[0]
    s = cust.now() + timedelta(days=1, hours=2)
    google.events["ev9"] = {"id": "ev9", "summary": f"Renewal call with {who['name']}", "status": "confirmed",
                            "start": {"dateTime": _utc(s)}, "end": {"dateTime": _utc(s + timedelta(minutes=30))}}
    text = said(svc.handle(OWN, "Prepare me for my next meeting"))
    assert text.startswith(f"**Prep · {who['name']}** · tomorrow") and "Renewal call" in text
    brief = said(svc.handle(OWN, "my day"))
    assert "Renewal call" in brief and "From Google" not in brief and "SIMULATED" not in brief


def test_every_starter_prompt_does_real_work(svc, llm):
    import agent
    assert len(agent.STARTER_PROMPTS) <= 5 and all(p.startswith("@lango-performance-coach ") for p in agent.STARTER_PROMPTS)
    assert not any(n in p for p in agent.STARTER_PROMPTS for n in ("Jordan", "Sarah", "Alex"))   # no demo names
    heads = {"What needs my attention today?": "Your day ·", "Prepare me for my next meeting": "**Prep · ",
             "Book a follow-up meeting next week": "With which customer?", "Analyze a sample call": "📞 **Jamie Fox",
             "Start the guided demo": "## Guided demo"}
    for p in agent.STARTER_PROMPTS:
        out = svc.handle(J, p)
        want = heads[p.split(" ", 1)[1]]
        assert any(want in r["text"] for r in out), p


def test_a_clear_request_closes_an_open_practice_instead_of_being_trapped(svc, llm):
    svc.handle(J, "hi")
    svc.handle(J, "Train me for Jordan")
    assert svc.store.get_state(D).get("practice")
    out = svc.handle(J, "@lango-performance-coach Prepare me for my next meeting")
    assert out[0]["text"].startswith("_Closed your practice with Jordan Lee (no feedback)._")
    assert "**Prep · Sarah Miller**" in out[0]["text"] and not svc.store.get_state(D).get("practice")
    svc.handle(J, "Train me for Jordan")
    p = svc.store.get_state(D)["practice"]
    rec = svc.store.get_practice(D, p)
    rec["started_at"] = "2026-01-01T00:00:00+00:00"                     # left open for a long time
    svc.store.save_practice(D, rec)
    assert "Closed your practice" in said(svc.handle(J, "What happened with Jordan?"))


def test_gmail_read_and_send_only_after_confirmation(svc, llm, google):
    _connect(svc, google)
    from conftest import SALES_1
    svc.handle(OWN, SALES_1)
    who = cust.directory(svc.store, OWN)[0]
    first = who["name"].split()[0]
    assert "Gmail**: connected" in said(svc.handle(OWN, "integrations"))
    svc.handle(OWN, f"Create follow-up drafts for {first}")
    ask = said(svc.handle(OWN, f"send the follow-up to {first}"))
    assert f"email for {first}:" in ask                                  # no address yet: asks, sends nothing
    svc.handle(OWN, f"email for {first}: kim@acme.example")
    inbox = said(svc.handle(OWN, f"check my emails with {first}"))
    assert "Question about pricing" in inbox
    out = svc.handle(OWN, f"send the follow-up to {first}")
    pid = _confirm(out)
    assert "kim@acme.example" in out[-1]["text"] and not any(m.get("labelIds") == ["SENT"] for m in google.mail.values())
    done = said(svc.handle(OWN, f"confirm {pid}"))
    assert "Sent to kim@acme.example" in done and "verified in Gmail" in done
    sent = [m for m in google.mail.values() if m["labelIds"] == ["SENT"]]
    assert len(sent) == 1 and sent[0]["to"] == "kim@acme.example"
    assert "Nothing is waiting" in said(svc.handle(OWN, f"confirm {pid}")) and len(
        [m for m in google.mail.values() if m["labelIds"] == ["SENT"]]) == 1   # never sent twice


def test_email_is_honest_when_not_connected(svc, llm):
    svc.handle(OWN, "hi")
    svc.handle(OWN, "my workspace")
    assert "Email is not connected." in said(svc.handle(OWN, "check my email"))


def test_a_starter_prompt_during_an_old_practice_runs_the_command(svc, llm):
    from conftest import SALES_1
    svc.handle(OWN, "hi")
    svc.handle(OWN, SALES_1)
    svc.handle(OWN, "practice")
    assert svc.store.get_state(OWN).get("practice")
    out = svc.handle(OWN, "@lango-performance-coach Start the guided demo")   # the screenshot's case, not idle
    assert out[0]["text"].startswith("_Closed your practice with Priya Nair (no feedback)._")
    assert "## Guided demo" in out[0]["text"] and "I did not understand" not in said(out)
    assert not svc.store.get_state(OWN).get("practice")
    svc.handle(OWN, "my workspace")
    svc.handle(OWN, "practice")
    assert "Priya Nair:" in said(svc.handle(OWN, "What happens today when a lead comes in?"))   # replies still go to her
    assert "You are in practice" in said(svc.handle(OWN, "history"))
