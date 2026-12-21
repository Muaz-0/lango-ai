"""The demo workspace: a ready-made, fictional set of customers, conversations, emails, a meeting and product
knowledge, so every action can be tried without connecting anything.

Each chat sender gets a private copy under their own workspace key, so one judge never sees another's demo and
demo records never mix with a user's own records. The story is dated relative to the day the copy is created.

The five conversation analyses were produced once by the real analysis engine (scripts/build_demo_seed.py) and are
stored in demo_seed.json. Loading the demo does not call the model."""
from __future__ import annotations

import copy
import json
import re
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path

from . import customers as cust
from . import demo_content as content
from .store import Store, employee_key
from .transcript import assign_roles, measures, split_turns, transcript_hash

SUFFIX = "::demo"
SEED_FILE = Path(__file__).with_name("demo_seed.json")
LABEL = "🧪 *Demo workspace: simulated data. The people, companies, emails and sources are fictional.*"
_TOKEN = re.compile(r"\[\[(day|iso):(-?\d+)\]\]")


def workspace(user: str) -> str:
    return user + SUFFIX


def is_demo(ws: str) -> bool:
    return ws.endswith(SUFFIX)


def _at(day: date, days: int, hhmm: str = "09:00") -> str:
    h, m = (int(x) for x in hhmm.split(":"))
    return datetime.combine(day + timedelta(days=days), time(h, m), tzinfo=timezone.utc).isoformat(timespec="seconds")


def conversation_turns(conv: dict) -> list[dict]:
    turns, unknown = assign_roles(split_turns(conv["transcript"]), content.EMPLOYEE["name"], conv["customer"])
    if unknown:
        raise ValueError(f"Demo conversation {conv['id']} has a speaker without a role.")
    return turns


def load_seed(day: date) -> dict:
    """The stored analyses, with the day tokens turned into dates around `day`."""
    text = SEED_FILE.read_text(encoding="utf-8")

    def put(m):
        iso = (day + timedelta(days=int(m.group(2)))).isoformat()
        return iso if m.group(1) == "iso" else cust.nice_date(iso)

    text = _TOKEN.sub(put, text)
    return json.loads(text)


def meta(store: Store, ws: str) -> dict | None:
    return store.get_record(ws, "demo", "meta")


def _touched(store: Store, ws: str) -> bool:
    """True once the judge has done something in this copy that is worth keeping."""
    return bool(store.list_practices(ws) or any(not r.get("seeded") for r in store.list_records(ws, "research"))
                or store.list_records(ws, "draft")
                or any(t["status"] == "done" or t.get("kind") not in ("commitment",) for t in store.list_tasks(ws)))


def ensure(store: Store, ws: str, today: date | None = None) -> bool:
    """Creates the demo copy if it does not exist. A copy from an earlier day that was never used is rebuilt, so
    'the meeting in two days' is still in two days. Returns True when a copy was (re)built."""
    today = today or cust.today()
    m = meta(store, ws)
    if m and (m["day"] == today.isoformat() or _touched(store, ws)):
        return False
    seed(store, ws, today)
    return True


def reset(store: Store, ws: str, today: date | None = None) -> None:
    seed(store, ws, today or cust.today())


def seed(store: Store, ws: str, today: date) -> None:
    assert is_demo(ws), "demo records are only ever written to a demo workspace"
    store.delete_everything(ws)
    data = load_seed(today)
    analyses = data["calls"]
    emp = content.EMPLOYEE["name"]
    for c in content.CUSTOMERS:
        sources = [{**{k: v for k, v in s.items() if k != "days"}, "simulated": True,
                    "published": (today + timedelta(days=s["days"])).isoformat()}
                   for s in content.SOURCES.get(c["key"], [])]
        store.put_record(ws, "customer", c["key"], {**copy.deepcopy(c), "demo": True, "sources": sources})
    store.put_record(ws, "product", "profile", {**copy.deepcopy(content.PRODUCT), "demo": True})
    store.put_record(ws, "employee", "me", {**content.EMPLOYEE, "demo": True})
    for e in content.EMAILS:
        store.put_record(ws, "email", e["id"], {**{k: v for k, v in e.items() if k != "days"}, "demo": True,
                                                "at": _at(today, e["days"], "16:00")})
    meetings = {}
    for mt in content.MEETINGS:
        at = _at(today, mt["days"], mt["time"])
        end = (datetime.fromisoformat(at) + timedelta(minutes=mt.get("minutes", 45))).isoformat()
        rec = {**{k: v for k, v in mt.items() if k != "days"}, "demo": True, "at": at, "end": end,
               "status": "confirmed"}
        store.put_record(ws, "meeting", mt["id"], rec)
        if mt["days"] >= 0:
            meetings.setdefault(mt["customer"], rec)
    for conv in sorted(content.CONVERSATIONS, key=lambda c: c["days"]):
        turns = conversation_turns(conv)
        saved = analyses[conv["id"]]
        call = store.add_call(ws, {
            "id": conv["id"], "created_at": _at(today, conv["days"], conv["time"]), "department": conv["department"],
            "employee": emp, "employee_key": employee_key(emp), "customer": conv["customer"],
            "transcript": conv["transcript"], "turns": turns, "hash": transcript_hash(turns),
            "analysis": saved["analysis"], "measures": measures(turns), "flags": [], "elapsed": saved["elapsed"],
            "kind": conv["kind"], "title": conv["title"], "demo": True, "recording": None})
        cust.save_commitments(store, ws, call, meetings.get(cust.key_of(conv["customer"])))
    for scope, found in (data.get("patterns") or {}).items():
        store.put_record(ws, "patterns", scope, found)
    # Research reports built by the same engine ahead of time, so "Research Jordan" answers at once. The source
    # list and its dates come from the customer record, so they always match today's copy.
    now = cust.datetime.now(cust.timezone.utc).isoformat(timespec="seconds")
    for key, report in (data.get("research") or {}).items():
        c = store.get_record(ws, "customer", key)
        if not c:
            continue
        sources = [{k: v for k, v in src.items() if k != "text"} for src in c.get("sources") or []]
        for src in sources:
            src["stale"] = bool(src.get("published")) and (today - cust.day_of(src["published"])).days > 365
        store.put_record(ws, "research", key, {**report, "sources": sources, "created_at": now, "seeded": True})
    store.put_record(ws, "demo", "meta", {"day": today.isoformat(), "analysed_at": data.get("built_at")})
