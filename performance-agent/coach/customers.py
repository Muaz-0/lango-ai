"""Customers and their history: who they are, which conversations, emails, meetings and commitments belong to them.

Everything here is read from saved records. Nothing is looked up outside the workspace."""
from __future__ import annotations

import os
import re
from datetime import date, datetime, timedelta, timezone

from .store import Store

GENERIC = {"customer", "client", "caller", "prospect", "buyer", "user", "lead", "guest", "member"}
WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
NUMBERS = {"a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7}


def key_of(name: str) -> str:
    return " ".join(str(name or "").lower().split())


def now() -> datetime:
    """The current time (UTC). LANGO_NOW (ISO, e.g. 2026-12-20T09:00:00+00:00) pins it, for tests and rehearsals."""
    pinned = os.getenv("LANGO_NOW", "").strip()
    if pinned:
        t = datetime.fromisoformat(pinned)
        return t if t.tzinfo else t.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc)


def today() -> date:
    return now().date()


def day_of(iso: str) -> date:
    return date.fromisoformat(iso[:10])


def nice_date(iso: str) -> str:
    d = day_of(iso)
    return f"{d.day} {d.strftime('%b %Y')}"


def relative(iso: str, now: date | None = None) -> str:
    n = (day_of(iso) - (now or today())).days
    if n == 0:
        return "today"
    if n == 1:
        return "tomorrow"
    if n == -1:
        return "yesterday"
    return f"in {n} days" if n > 0 else f"{-n} days ago"


# ---------- directory ----------

def directory(store: Store, ws: str) -> list[dict]:
    """Saved customer profiles, plus anyone who appears as the customer of a saved conversation."""
    out = {c["key"]: c for c in store.list_records(ws, "customer")}
    for call in store.list_calls(ws):
        k = key_of(call["customer"])
        if k and k not in GENERIC and k not in out:
            out[k] = {"key": k, "name": call["customer"], "department": call["department"], "derived": True}
    return list(out.values())


def find(store: Store, ws: str, text: str) -> list[dict]:
    """Customers named in a sentence. Full names win over first names. More than one result means the name is
    ambiguous and the caller must ask."""
    low = " " + re.sub(r"[^\w\s&'-]", " ", str(text or "").lower()) + " "
    people = directory(store, ws)
    full = [c for c in people if f" {c['key']} " in low or f" {c['key']}'s " in low]
    if full:
        return full
    hits = []
    for c in people:
        words = [w for w in c["key"].split() if len(w) > 2]
        if any(re.search(rf"\b{re.escape(w)}(?:'s)?\b", low) for w in words) or _company_named(c, low):
            hits.append(c)
    return hits


# Words that end many company names and say nothing about which company it is.
_GENERIC = {"cafe", "cafes", "café", "cafés", "ltd", "limited", "inc", "llc", "plc", "gmbh", "co", "company", "group",
            "centre", "centres", "center", "centers", "shop", "shops", "store", "stores", "the", "and", "&"}


def _company_named(c: dict, low: str) -> bool:
    """The customer's company named in full, by its core ("Harbour & Vine" for "Harbour & Vine Cafés"), or by its
    first distinctive word ("Greenway")."""
    company = key_of(c.get("company", ""))
    if not company:
        return False
    words = re.sub(r"[^\w\s&'-]", " ", company).split()
    core = list(words)
    while core and core[-1] in _GENERIC:
        core.pop()
    first = next((w for w in words if w not in _GENERIC and len(w.strip("'s")) >= 4), "")
    return (f" {company} " in low or (len(core) > 1 and f" {' '.join(core)} " in low)
            or bool(first and re.search(rf"\b{re.escape(first.removesuffix(chr(39) + 's'))}(?:'s)?\b", low)))


def get(store: Store, ws: str, key: str) -> dict | None:
    return next((c for c in directory(store, ws) if c["key"] == key), None)


def calls_for(store: Store, ws: str, customer: dict) -> list[dict]:
    return [c for c in store.list_calls(ws) if key_of(c["customer"]) == customer["key"]]


def emails_for(store: Store, ws: str, customer: dict) -> list[dict]:
    return sorted([e for e in store.list_records(ws, "email") if e.get("customer") == customer["key"]],
                  key=lambda e: e["at"])


def meetings(store: Store, ws: str, customer: dict | None = None, upcoming: bool = True) -> list[dict]:
    """Calendar entries saved in the workspace. No external calendar is read."""
    now = today()
    out = [m for m in store.list_records(ws, "meeting")
           if m.get("status") != "cancelled" and (customer is None or m.get("customer") == customer["key"])
           and ((day_of(m["at"]) >= now) if upcoming else (day_of(m["at"]) < now))]
    return sorted(out, key=lambda m: m["at"])


def tasks_for(store: Store, ws: str, customer: dict) -> list[dict]:
    ids = {c["id"] for c in calls_for(store, ws, customer)}
    return [t for t in store.list_tasks(ws) if t.get("customer") == customer["key"] or t.get("call_id") in ids]


def product(store: Store, ws: str) -> dict | None:
    return store.get_record(ws, "product", "profile")


# ---------- commitments ----------

def resolve_due(text: str, made_on: date, next_meeting: date | None = None) -> date | None:
    """Turns the time a speaker gave ('tomorrow', 'in two days', 'before the meeting') into a date, counted from the
    day of the conversation. Returns None when no time was given or it cannot be read."""
    t = key_of(text)
    if not t:
        return None
    if "meeting" in t or "before then" in t or "demo" in t:
        return next_meeting
    if "today" in t or "this afternoon" in t or "this evening" in t or "end of the day" in t or "end of day" in t:
        return made_on
    if "tomorrow" in t:
        return made_on + timedelta(days=1)
    m = re.search(r"(\d+|an?|one|two|three|four|five|six|seven)\s+(working |business )?(hour|day|week)s?", t)
    if m:
        n = int(m.group(1)) if m.group(1).isdigit() else NUMBERS[m.group(1)]
        return made_on + timedelta(days=0 if m.group(3) == "hour" else n * (7 if m.group(3) == "week" else 1))
    for i, day in enumerate(WEEKDAYS):
        if day in t:
            ahead = (i - made_on.weekday()) % 7
            return made_on + timedelta(days=ahead or 7)
    if "next week" in t:
        return made_on + timedelta(days=7)
    if "this week" in t or "end of the week" in t:
        return made_on + timedelta(days=max(0, 4 - made_on.weekday()))
    return None


def due_state(task: dict, now: date | None = None) -> tuple[str, int | None]:
    """('overdue', days) | ('due', days) | ('undated', None) | ('done', None)"""
    if task["status"] == "done":
        return "done", None
    if not task.get("due"):
        return "undated", None
    n = (day_of(task["due"]) - (now or today())).days
    return ("overdue", -n) if n < 0 else ("due", n)


_TIME_WORDS = re.compile(r"\b(tomorrow|today|before the meeting|before then)\b", re.I)


def save_commitments(store: Store, ws: str, call: dict, next_meeting: dict | None) -> list[dict]:
    """Turns what the employee promised in a conversation into follow-up tasks, each with the line that shows the
    promise. A due date is set only when the speaker gave a time that can be read."""
    made_on = day_of(call["created_at"])
    out = []
    by_ref = {t.get("ref"): t for t in store.list_tasks(ws) if t.get("kind") == "commitment" and t.get("ref")}
    for i, c in enumerate(call["analysis"].get("commitments", [])):
        if c["who"] != "employee":
            continue
        said = c["due"] or (c["ev"]["quote"] if _TIME_WORDS.search(c["ev"]["quote"]) else "")
        due = resolve_due(said, made_on, day_of(next_meeting["at"]) if next_meeting else None)
        first = by_ref.get(c.get("restates"))
        if first and first["status"] != "done":
            # The same promise made again: one task, with each time it was repeated. Its first due date stays, so
            # a promise that slipped still shows as late.
            again = [*first.get("again", []), {"ev": c["ev"], "made_at": call["created_at"], "call_id": call["id"],
                                                "due": due.isoformat() if due else None}]
            by_ref[first["ref"]] = store.update_task(ws, first["id"], {"again": again}) or first
            continue
        out.append(store.add_task(ws, c["what"], call_id=call["id"], employee=call["employee_key"],
                                  employee_name=call["employee"], when=c["due"], kind="commitment",
                                  extra={"customer": key_of(call["customer"]), "ev": c["ev"],
                                         "due": due.isoformat() if due else None, "made_at": call["created_at"],
                                         "ref": f"{call['id']}#{i}"}))
    return out


def earlier_promises(store: Store, ws: str, customer: str) -> list[dict]:
    """Open promises already made to a customer, as the analysis expects them, so a promise made again is linked."""
    key = key_of(customer)
    return [{"ref": t["ref"], "text": t["text"]} for t in store.list_tasks(ws)
            if t.get("kind") == "commitment" and t.get("customer") == key and t.get("ref") and t["status"] != "done"]


def commitments(store: Store, ws: str, customer: dict | None = None) -> list[dict]:
    tasks = tasks_for(store, ws, customer) if customer else store.list_tasks(ws)
    return [t for t in tasks if t.get("kind") == "commitment"]


def customer_promises(store: Store, ws: str, customer: dict | None = None) -> list[dict]:
    """What customers promised to do, taken from the saved conversation analyses."""
    calls = calls_for(store, ws, customer) if customer else store.list_calls(ws)
    return [{**c, "call": call["id"], "customer": call["customer"], "at": call["created_at"]}
            for call in calls for c in call["analysis"].get("commitments", []) if c["who"] == "customer"]
