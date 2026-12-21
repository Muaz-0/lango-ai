"""Calendars behind one interface, so every workflow (the daily brief, meeting preparation, scheduling) runs the same
code on the demo and on a real account. Only the adapter differs:

- DemoCalendar: simulated events stored in the person's private demo copy. Never touches a real calendar.
- GoogleCalendar: the authorised Google account of this workspace (see oauth.py). Every result comes from Google.
- NotConnected: a real workspace without a calendar. It refuses to list or change anything, and says so.

Reading needs no confirmation. Creating, moving and cancelling are only ever called after the person confirmed a
preview (see engine.py), and each is checked afterwards by reading the event back."""
from __future__ import annotations

import hashlib
import re
from dataclasses import asdict, dataclass, field
from datetime import datetime, time, timedelta, timezone

import httpx

from . import customers as cust
from .store import Store
from .when import WORK, zone

GOOGLE_API = "https://www.googleapis.com/calendar/v3"


class CalendarError(Exception):
    """A calendar step failed. The message is safe to show."""


class NotConnectedError(CalendarError):
    pass


@dataclass
class Event:
    id: str
    title: str
    start: datetime
    end: datetime
    customer: str | None = None            # customer key in this workspace, when the event is about one
    attendees: list[str] = field(default_factory=list)
    location: str = ""
    link: str = ""
    agenda: str = ""
    status: str = "confirmed"              # confirmed | cancelled
    source: str = "demo"                   # demo | google
    call_id: str | None = None             # a saved conversation that took place in this meeting

    def to_dict(self) -> dict:
        d = asdict(self)
        d["start"], d["end"] = self.start.isoformat(), self.end.isoformat()
        return d


def _dt(value: str) -> datetime:
    v = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return v if v.tzinfo else v.replace(tzinfo=timezone.utc)


def event_id(ws: str, key: str) -> str:
    """A stable event id for one confirmed request, in Google's allowed alphabet (base32hex: 0-9 and a-v), so a
    retried creation finds the event it already made instead of making a second one."""
    digits = hashlib.sha256(f"{ws}|{key}".encode()).hexdigest()
    return "lango" + "".join("0123456789abcdefghijklmnopqrstuv"[int(c, 16) * 2 % 32] for c in digits[:26])


class Provider:
    name = "calendar"
    simulated = False

    def __init__(self, store: Store, ws: str, tz_name: str = "UTC"):
        self.store, self.ws, self.tz = store, ws, zone(tz_name)

    def connected(self) -> bool:
        return True

    # reading
    def events(self, start: datetime, end: datetime, query: str | None = None) -> list[Event]:
        raise NotImplementedError

    def get(self, event_id_: str) -> Event | None:
        raise NotImplementedError

    def busy(self, start: datetime, end: datetime) -> list[tuple[datetime, datetime]]:
        return [(e.start, e.end) for e in self.events(start, end) if e.status != "cancelled"]

    # changing (only after a confirmed preview)
    def create(self, ev: Event, key: str) -> Event:
        raise NotImplementedError

    def move(self, event_id_: str, start: datetime, end: datetime) -> Event:
        raise NotImplementedError

    def cancel(self, event_id_: str) -> Event:
        raise NotImplementedError

    # shared logic
    def upcoming(self, now: datetime, days: int = 7) -> list[Event]:
        return [e for e in self.events(now - timedelta(hours=1), now + timedelta(days=days)) if e.end > now
                and e.status != "cancelled"]

    def free_slots(self, start: datetime, end: datetime, minutes: int = 30, limit: int = 3,
                   now: datetime | None = None) -> list[tuple[datetime, datetime]]:
        """Open slots inside working hours, from the calendar's own busy times. Nothing is assumed free."""
        busy = sorted(self.busy(start, end))
        out, day = [], start.astimezone(self.tz).date()
        last = end.astimezone(self.tz).date()
        while day <= last and len(out) < limit:
            if day.weekday() < 5:
                lo = max(start, datetime.combine(day, WORK[0], self.tz), now or start)
                hi = min(end, datetime.combine(day, WORK[1], self.tz))
                t = lo if lo.minute in (0, 30) and lo.second == 0 else lo.replace(second=0, microsecond=0) + timedelta(
                    minutes=(30 - lo.minute % 30) % 30 or 30)
                while t + timedelta(minutes=minutes) <= hi and len(out) < limit:
                    s, e = t, t + timedelta(minutes=minutes)
                    if not any(b0 < e and s < b1 for b0, b1 in busy):
                        out.append((s, e))
                        t = e + timedelta(minutes=30)
                    else:
                        t += timedelta(minutes=30)
            day += timedelta(days=1)
        return out

    def link_customer(self, ev: Event) -> Event:
        """Which saved customer an event is about: an attendee's email, or the customer's name or company in its
        title or agenda. Left empty when unsure."""
        if ev.customer:
            return ev
        people = cust.directory(self.store, self.ws)
        emails = {a.lower() for a in ev.attendees}
        by_mail = [c for c in people if c.get("email") and c["email"].lower() in emails]
        if len(by_mail) == 1:
            ev.customer = by_mail[0]["key"]
            return ev
        found = cust.find(self.store, self.ws, f"{ev.title} {ev.agenda} {' '.join(ev.attendees)}")
        if len(found) == 1:
            ev.customer = found[0]["key"]
        return ev


class NotConnected(Provider):
    name = "Google Calendar"

    def connected(self) -> bool:
        return False

    def _refuse(self, *_a, **_k):
        raise NotConnectedError("Google Calendar is not connected, so I cannot read or change your meetings. "
                                "Say `connect calendar` to connect it.")

    events = get = busy = create = move = cancel = _refuse


class DemoCalendar(Provider):
    """Simulated events in the demo copy (records of kind "meeting"). Changes persist in that copy only."""
    name = "Demo calendar (simulated)"
    simulated = True

    def _to_event(self, r: dict) -> Event:
        start = _dt(r["at"])
        end = _dt(r["end"]) if r.get("end") else start + timedelta(minutes=int(r.get("minutes") or 45))
        return Event(id=r["id"], title=r.get("title", "Meeting"), start=start, end=end, customer=r.get("customer"),
                     attendees=list(r.get("with") or []), location=r.get("channel", ""), link=r.get("link", ""),
                     agenda=r.get("agenda", ""), status=r.get("status", "confirmed"), source="demo",
                     call_id=r.get("call_id"))

    def _all(self) -> list[Event]:
        return [self._to_event(r) for r in self.store.list_records(self.ws, "meeting")]

    def events(self, start, end, query=None):
        q = (query or "").lower()
        out = [e for e in self._all() if e.start < end and e.end > start
               and (not q or q in f"{e.title} {e.agenda} {' '.join(e.attendees)} {e.customer or ''}".lower())]
        return sorted(out, key=lambda e: e.start)

    def get(self, event_id_):
        r = self.store.get_record(self.ws, "meeting", event_id_)
        return self._to_event(r) if r else None

    def create(self, ev, key):
        eid = event_id(self.ws, key)
        if self.store.get_record(self.ws, "meeting", eid):       # the same confirmed request, retried
            return self.get(eid)
        self.store.put_record(self.ws, "meeting", eid, {
            "customer": ev.customer, "title": ev.title, "at": ev.start.astimezone(timezone.utc).isoformat(),
            "end": ev.end.astimezone(timezone.utc).isoformat(), "with": ev.attendees, "agenda": ev.agenda,
            "channel": ev.location or "Video meeting", "status": "confirmed", "demo": True, "created_by": "lango",
            "source": "Demo calendar entry (simulated). No real calendar is connected."})
        return self.get(eid)

    def move(self, event_id_, start, end):
        r = self.store.get_record(self.ws, "meeting", event_id_)
        if not r:
            raise CalendarError("That meeting no longer exists in the demo calendar.")
        self.store.put_record(self.ws, "meeting", event_id_, {**r, "at": start.astimezone(timezone.utc).isoformat(),
                                                               "end": end.astimezone(timezone.utc).isoformat()})
        return self.get(event_id_)

    def cancel(self, event_id_):
        r = self.store.get_record(self.ws, "meeting", event_id_)
        if not r:
            raise CalendarError("That meeting no longer exists in the demo calendar.")
        self.store.put_record(self.ws, "meeting", event_id_, {**r, "status": "cancelled"})
        return self.get(event_id_)


class GoogleCalendar(Provider):
    """The workspace's own Google Calendar ("primary"), through the Calendar API v3 with this workspace's token."""
    name = "Google Calendar"

    def __init__(self, store, ws, tz_name="UTC", tokens=None, http=None):
        super().__init__(store, ws, tz_name)
        from . import oauth
        self._oauth = oauth
        self._tokens = tokens
        self._http = http or httpx

    def _request(self, method: str, path: str, **kw) -> dict:
        token = self._oauth.access_token(self.store, self.ws, http=self._http)
        try:
            r = self._http.request(method, f"{GOOGLE_API}{path}", headers={"Authorization": f"Bearer {token}"},
                                   timeout=20.0, **kw)
        except httpx.HTTPError as e:
            raise CalendarError(f"Google Calendar could not be reached ({type(e).__name__}).") from e
        if r.status_code == 401:
            raise NotConnectedError("Google Calendar access has expired or was removed. Say `connect calendar` to "
                                    "connect it again.")
        if r.status_code == 409:
            return {"_conflict": True}
        if r.status_code == 404:
            return {"_missing": True}
        if r.status_code >= 400:
            raise CalendarError(f"Google Calendar refused the request (HTTP {r.status_code}).")
        return r.json() if r.content else {}

    def _to_event(self, g: dict) -> Event:
        s, e = g.get("start", {}), g.get("end", {})
        start = _dt(s["dateTime"]) if "dateTime" in s else datetime.combine(
            datetime.fromisoformat(s["date"]).date(), time(0), self.tz)
        end = _dt(e["dateTime"]) if "dateTime" in e else datetime.combine(
            datetime.fromisoformat(e["date"]).date(), time(0), self.tz)
        ev = Event(id=g["id"], title=g.get("summary") or "(no title)", start=start, end=end,
                   attendees=[a.get("email", "") for a in g.get("attendees", []) if not a.get("self")],
                   location=g.get("location", ""), link=g.get("hangoutLink") or g.get("htmlLink", ""),
                   agenda=(g.get("description") or "")[:600], status=g.get("status", "confirmed"), source="google")
        ref = self.store.get_record(self.ws, "event_ref", ev.id)
        if ref:
            ev.customer = ref.get("customer")
        return self.link_customer(ev)

    def events(self, start, end, query=None):
        params = {"timeMin": start.astimezone(timezone.utc).isoformat(), "timeMax": end.astimezone(timezone.utc).isoformat(),
                  "singleEvents": "true", "orderBy": "startTime", "maxResults": "50"}
        if query:
            params["q"] = query
        data = self._request("GET", "/calendars/primary/events", params=params)
        return [self._to_event(g) for g in data.get("items", []) if g.get("status") != "cancelled"]

    def get(self, event_id_):
        g = self._request("GET", f"/calendars/primary/events/{event_id_}")
        return None if g.get("_missing") else self._to_event(g)

    def busy(self, start, end):
        body = {"timeMin": start.astimezone(timezone.utc).isoformat(), "timeMax": end.astimezone(timezone.utc).isoformat(),
                "items": [{"id": "primary"}]}
        data = self._request("POST", "/freeBusy", json=body)
        cal = (data.get("calendars") or {}).get("primary") or {}
        if cal.get("errors"):
            raise CalendarError("Google Calendar could not report availability.")
        return [(_dt(b["start"]), _dt(b["end"])) for b in cal.get("busy", [])]

    def create(self, ev, key):
        eid = event_id(self.ws, key)
        body = {"id": eid, "summary": ev.title, "description": ev.agenda,
                "start": {"dateTime": ev.start.isoformat()}, "end": {"dateTime": ev.end.isoformat()}}
        if ev.location:
            body["location"] = ev.location
        # sendUpdates=none: Google sends no invitation emails. Inviting people is a separate, confirmed step.
        out = self._request("POST", "/calendars/primary/events", params={"sendUpdates": "none"}, json=body)
        made = self.get(eid)                       # a retried request finds its own event (409 above)
        if not made:
            raise CalendarError("Google Calendar did not confirm the new event.")
        del out
        return made

    def move(self, event_id_, start, end):
        self._request("PATCH", f"/calendars/primary/events/{event_id_}", params={"sendUpdates": "none"},
                      json={"start": {"dateTime": start.isoformat()}, "end": {"dateTime": end.isoformat()}})
        moved = self.get(event_id_)
        if not moved or abs((moved.start - start).total_seconds()) > 60:
            raise CalendarError("Google Calendar did not confirm the new time.")
        return moved

    def cancel(self, event_id_):
        before = self.get(event_id_)
        if not before:
            raise CalendarError("That event no longer exists in Google Calendar.")
        self._request("DELETE", f"/calendars/primary/events/{event_id_}", params={"sendUpdates": "none"})
        after = self.get(event_id_)
        if after and after.status != "cancelled":
            raise CalendarError("Google Calendar did not confirm the cancellation.")
        before.status = "cancelled"
        return before


def provider_for(store: Store, ws: str, tz_name: str = "UTC") -> Provider:
    """The calendar of a workspace: the simulated one in a demo copy, Google when this workspace authorised it."""
    from . import demo, oauth
    if demo.is_demo(ws):
        return DemoCalendar(store, ws, tz_name)
    if oauth.is_connected(store, ws):
        return GoogleCalendar(store, ws, tz_name)
    return NotConnected(store, ws, tz_name)


def save_ref(store: Store, ws: str, ev: Event, action: str) -> None:
    """Remembers an event Lango created or changed, and which customer it is about, for the customer timeline."""
    store.put_record(ws, "event_ref", ev.id, {"customer": ev.customer, "title": ev.title, "start": ev.start.isoformat(),
                                              "end": ev.end.isoformat(), "status": ev.status, "source": ev.source,
                                              "action": action})


def title_for(customer: dict | None, text: str) -> str:
    m = re.search(r"\babout\s+(.{3,60}?)(?:\s+(?:on|at|next|tomorrow|this)\b|[.?!]|$)", text, re.I)
    topic = m.group(1).strip() if m else "Follow-up"
    return f"{topic[0].upper() + topic[1:]} with {customer['name']}" if customer else topic[0].upper() + topic[1:]
