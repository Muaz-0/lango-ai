"""The V5 workflows: the daily business brief, meetings (read, availability, schedule, move, cancel), customer
timelines and promises, notes and tasks. They run the same code on the demo and on a real workspace; only the
calendar adapter differs (calendar.py).

Rules kept throughout:
- Reading needs no confirmation. Changing a calendar always shows a preview first and runs only after the person
  confirms; the result is read back from the calendar before it is reported.
- Nothing is reported as done unless the store or the calendar confirmed it.
- A demo copy shows DEMO DATA — SIMULATED on everything; a real workspace never shows invented meetings.
"""
from __future__ import annotations

import os
import re
import secrets
from datetime import datetime, timedelta

from . import calendar as cal
from . import customers as cust
from . import demo, mail, oauth, views
from .actions import reply
from .render import plural
from .when import nice, parse, span, zone

DEMO_TAG = "🧪 **DEMO DATA — SIMULATED**"
PROPOSAL_TTL = timedelta(minutes=30)


def _late(t: dict) -> str:
    n = cust.due_state(t)[1] or 0
    return f"overdue by {plural(n, 'day')}"


def _clock(dt: datetime, tz) -> str:
    return dt.astimezone(tz).strftime("%H:%M")


class Workflows:
    # ---------- shared helpers ----------

    def _tz_name(self, ws: str) -> str:
        return self.store.get_state(ws).get("tz") or os.getenv("LANGO_TIMEZONE") or "UTC"

    def _cal(self, ws: str) -> cal.Provider:
        return cal.provider_for(self.store, ws, self._tz_name(ws))

    def _upcoming_meetings(self, ws: str, days: int = 30) -> list[dict]:
        """Upcoming meetings with a known customer, as meeting records: the demo's simulated ones, or the events of a
        connected Google Calendar. Empty when no calendar is connected: nothing is invented."""
        if demo.is_demo(ws):
            return cust.meetings(self.store, ws)
        provider = self._cal(ws)
        if not provider.connected():
            return cust.meetings(self.store, ws)
        try:
            events = provider.upcoming(cust.now(), days)
        except cal.CalendarError:
            return []
        return [{"id": e.id, "title": e.title, "at": e.start.isoformat(), "end": e.end.isoformat(),
                 "with": e.attendees, "channel": e.location or "", "agenda": e.agenda, "customer": e.customer,
                 "source": e.source} for e in events if e.customer]

    def _meeting_for(self, ws: str, customer: dict) -> dict | None:
        return next((m for m in self._upcoming_meetings(ws) if m["customer"] == customer["key"]), None)

    def _open_promises(self, ws: str, key: str | None) -> list[dict]:
        c = cust.get(self.store, ws, key) if key else None
        return [t for t in cust.commitments(self.store, ws, c) if t["status"] != "done"] if c else []

    def _event_line(self, ws: str, e: cal.Event, tz, now: datetime, with_day: bool = True) -> str:
        who = cust.get(self.store, ws, e.customer) if e.customer else None
        bits = [f"**{span(e.start, e.end, tz, now) if with_day else _clock(e.start, tz) + '–' + _clock(e.end, tz)}**",
                e.title]
        if e.attendees:
            bits.append(", ".join(e.attendees[:3]))
        if e.location:
            bits.append(e.location)
        extra = []
        if who:
            promises = self._open_promises(ws, who["key"])
            late = [t for t in promises if cust.due_state(t)[0] == "overdue"]
            if promises:
                extra.append(f"{plural(len(promises), 'open promise')}" + (f", {len(late)} overdue" if late else ""))
            if e.end > now:
                extra.append("brief ready" if self.store.get_record(ws, "brief", who["key"]) else "needs preparation")
        if e.status == "cancelled":
            extra.append("cancelled")
        return "- " + " · ".join(bits) + (f" · *{', '.join(extra)}*" if extra else "")

    def _calendar_problem(self, ws: str, provider: cal.Provider, err: Exception | None = None) -> str:
        if err is not None:
            return f"⚠️ {err}"
        if provider.connected():
            return ""
        missing = oauth.missing_config()
        if missing:
            return ("📅 Google Calendar is not connected. This installation is not set up for it yet "
                    f"(missing: {', '.join(missing)}; see docs/CALENDAR_SETUP.md). I show no meetings rather than "
                    "invent them.")
        return "📅 Google Calendar is not connected. Say `connect calendar` to connect it. I show no meetings " \
               "rather than invent them."

    # ---------- the daily business brief ----------

    def act_brief(self, ws: str, st: dict, first_time: bool = False) -> list[dict]:
        now, tz = cust.now(), zone(self._tz_name(ws))
        provider = self._cal(ws)
        is_demo = demo.is_demo(ws)
        events, problem = [], ""
        try:
            events = provider.upcoming(now, days=7) if provider.connected() else []
        except cal.CalendarError as e:
            problem = self._calendar_problem(ws, provider, e)
        problem = problem or self._calendar_problem(ws, provider)
        local_today = now.astimezone(tz).date()
        today_ev = [e for e in events if e.start.astimezone(tz).date() == local_today]
        later = [e for e in events if e.start.astimezone(tz).date() != local_today][:3]

        promises = [t for t in cust.commitments(self.store, ws) if t["status"] != "done"]
        overdue = [t for t in promises if cust.due_state(t)[0] == "overdue"]
        due_today = [t for t in promises if cust.due_state(t) == ("due", 0)]
        drafts = [d for d in self.store.list_records(ws, "draft") if d.get("status") == "draft"]
        calls = sorted(self.store.list_calls(ws), key=lambda c: c["created_at"], reverse=True)
        unanswered = sum(len(c["analysis"].get("unanswered") or []) for c in calls[:6])
        needs_prep = [e for e in events if e.customer and (e.start - now) < timedelta(days=3)
                      and not self.store.get_record(ws, "brief", e.customer)]

        me = self._me(ws)
        day = f"{now.astimezone(tz).strftime('%a')} {local_today.day} {local_today.strftime('%b')}"
        out = [f"☀️ **Your day · {day}**"]
        if is_demo:
            out.append(f"🧪 DEMO DATA — SIMULATED · you are {me['name']} at {me['company']}")
        if problem:
            out.append(problem.split(". I show")[0] + ".")
        for e in today_ev[:3]:
            out.append(self._short_event(ws, e, tz, now, "today"))
        for e in later[:2]:
            out.append(self._short_event(ws, e, tz, now))
        if not today_ev and not later and not problem:
            out.append("📅 No meetings in the next 7 days.")
        att = []
        if overdue:
            att.append(f"⏰ {plural(len(overdue), 'promise')} overdue")
        if due_today:
            att.append(f"{len(due_today)} due today")
        if drafts:
            att.append(f"✉️ {plural(len(drafts), 'draft')} to approve")
        if unanswered:
            att.append(f"❓ {plural(unanswered, 'open question')}")
        if att:
            out.append(" · ".join(att))
        rec, rec_button = self._recommendation(ws, events, overdue, needs_prep, calls, now, tz)
        out.append(f"👉 {rec}")
        if first_time:
            out.append(f"_Tip: start messages with `{views.MENTION_TIP.split('`')[1]}` · send a call recording or "
                       "transcript any time · tap 🎙️ to talk._")
        who_next = rec_button[1].split("for ", 1)[-1].split("'")[0] if rec_button[1].startswith("Prepare me for ") else ""
        buttons = [rec_button, ("Rehearse", f"Train me for {who_next}") if who_next else None,
                   ("My report", "send my performance report") if calls else ("Sample call", "Analyze a sample call"),
                   ("Guided demo", "start guided demo") if is_demo else ("Meetings", "Show my meetings this week")]
        seen, uniq = set(), []
        for b in buttons:
            if b and b[1] not in seen:
                seen.add(b[1])
                uniq.append(b)
        return [{**reply("\n".join(out), *uniq[:4], card="Your day"), "home": True}]

    def _short_event(self, ws: str, e: cal.Event, tz, now: datetime, day: str = "") -> str:
        who = cust.get(self.store, ws, e.customer) if e.customer else None
        when = f"{day or e.start.astimezone(tz).strftime('%a')} {_clock(e.start, tz)}"
        bits = [f"📅 **{when}** {who['name'] if who else e.title}"]
        if who:
            bits.append(e.title.replace(f" with {who['name']}", ""))
            if e.end > now and not self.store.get_record(ws, "brief", who["key"]):
                bits.append("needs prep")
        return " · ".join(bits)

    def _recommendation(self, ws, events, overdue, needs_prep, calls, now, tz):
        """One next step, always backed by a record: a meeting, a promise or saved scores."""
        soon = [e for e in events if e.customer and timedelta(0) <= e.start - now < timedelta(hours=72)]
        for e in soon:
            late = [t for t in overdue if t.get("customer") == e.customer]
            if late:
                who = cust.get(self.store, ws, e.customer)
                t = late[0]
                return (f"{who['name'].split()[0]} is still waiting for “{t['text']}” ({_late(t)}). Prepare before "
                        f"the meeting.", ("Prepare now", f"Prepare me for {who['name'].split()[0]}'s meeting"))
        if overdue:
            t = overdue[0]
            who = cust.get(self.store, ws, t.get("customer", ""))
            name = who["name"] if who else "a customer"
            return (f"You promised {name}: “{t['text']}” ({_late(t)}). Send the follow-up.", ("Draft follow-up", f"Create follow-up drafts for {name.split()[0]}"))
        if needs_prep:
            e = needs_prep[0]
            who = cust.get(self.store, ws, e.customer)
            return (f"Prepare for {e.title} with {who['name']} ({nice(e.start, tz, now)}).",
                    ("Prepare now", f"Prepare me for {who['name'].split()[0]}'s meeting"))
        if len(calls) >= 2:
            return ("Practise the skill that came out weakest in your saved calls.",
                    ("Practise", "Practise my biggest weakness"))
        if calls:
            return ("Analyse another call: one call is not enough to see a pattern.", ("Sample call", "Analyze a sample call"))
        return ("Paste a call transcript, or try `Analyze a sample call`.", ("Sample call", "Analyze a sample call"))

    # ---------- meetings ----------

    def act_meetings(self, ws: str, st: dict, text: str) -> list[dict]:
        now, tz = cust.now(), zone(self._tz_name(ws))
        provider = self._cal(ws)
        if not provider.connected():
            return [reply(self._calendar_problem(ws, provider), ("Connect calendar", "connect calendar"),
                          ("Open the demo", "demo"))]
        w = parse(text, now.astimezone(tz))
        past = bool(re.search(r"\b(last|previous|past|recent)\b", text, re.I))
        window = w.window(tz) or ((now - timedelta(days=30), now) if past else (now, now + timedelta(days=7)))
        if re.search(r"\bnext\b", text, re.I) and not (w.day or w.start_day) and not past:
            window = (now, now + timedelta(days=30))
        found = cust.find(self.store, ws, text)
        customer = found[0] if len(found) == 1 else None
        try:
            events = provider.events(*window)
        except cal.CalendarError as e:
            return [reply(self._calendar_problem(ws, provider, e))]
        events = [e for e in events if e.status != "cancelled" and (not customer or e.customer == customer["key"])]
        if not past:
            events = [e for e in events if e.end > now]
        if re.search(r"\bnext (meeting|call)\b", text, re.I) and events:
            events = events[:1]
        span = "the next 30 days" if (window[1] - window[0]).days >= 29 else \
            f"{nice(window[0], tz).split(',')[0]} to {nice(window[1] - timedelta(seconds=1), tz).split(',')[0]}"
        head = f"## {'Past meetings' if past else 'Meetings'}{' with ' + customer['name'] if customer else ''} · {span}"
        lines = [head] + ([DEMO_TAG + " · " + provider.name] if provider.simulated else [f"From {provider.name}."])
        lines += [""] + ([self._event_line(ws, e, tz, now) for e in events[:12]] or ["- No meetings in that period."])
        if customer:
            self._remember(ws, st, customer)
        nxt = next((e for e in events if e.customer and e.end > now), None)
        who = cust.get(self.store, ws, nxt.customer) if nxt else customer
        first = who["name"].split()[0] if who else ""
        buttons = ([("Prepare next", f"Prepare me for {first}'s meeting")] if who else []) + [
            ("Find a time", "When am I free this week?")] + (
            [("Schedule", f"Schedule a meeting with {first} next week")] if who else [])
        return [reply("\n".join(lines), *buttons, card="Meetings")]

    def act_availability(self, ws: str, st: dict, text: str) -> list[dict]:
        now, tz = cust.now(), zone(self._tz_name(ws))
        provider = self._cal(ws)
        if not provider.connected():
            return [reply(self._calendar_problem(ws, provider), ("Connect calendar", "connect calendar"))]
        w = parse(text, now.astimezone(tz))
        window = w.window(tz) or (now, now + timedelta(days=5))
        minutes = w.minutes or 30
        try:
            slots = provider.free_slots(max(window[0], now), window[1], minutes, limit=5, now=now)
        except cal.CalendarError as e:
            return [reply(self._calendar_problem(ws, provider, e))]
        src = f"{DEMO_TAG} · " if provider.simulated else ""
        lines = [f"## Free {minutes}-minute slots", f"{src}Checked against {provider.name}, working hours 09:00–17:00 "
                 f"{self._tz_name(ws)}.", ""]
        lines += [f"- {span(s, e, tz, now)}" for s, e in slots] or ["- No free slot in that period."]
        found = cust.find(self.store, ws, text)
        who = found[0] if len(found) == 1 else cust.get(self.store, ws, st.get("last_customer", ""))
        buttons = [(f"Book {s.astimezone(tz).strftime('%a %H:%M')}",
                    f"Schedule a meeting with {who['name']} on {s.astimezone(tz).date().isoformat()} at "
                    f"{s.astimezone(tz).strftime('%H:%M')} for {minutes} minutes") for s, _ in slots[:3]] if who else []
        return [reply("\n".join(lines), *buttons, card="Book a slot" if buttons else None)]

    def _who_for_meeting(self, ws: str, st: dict, text: str, verb: str) -> tuple[dict | None, list[dict] | None]:
        found = cust.find(self.store, ws, text)
        if len(found) == 1:
            return found[0], None
        people = cust.directory(self.store, ws)
        if not people:
            return None, [reply("There is no customer saved in this workspace yet. Paste a call first, or try the "
                                "`demo`.")]
        return None, [reply("With which customer?", *[(c["name"], f"{verb} with {c['name']} {self._when_words(text)}")
                                                       for c in (found or people)[:4]], card="Choose one")]

    @staticmethod
    def _when_words(text: str) -> str:
        m = re.search(r"\b(today|tomorrow|next week|this week|on \w+|next \w+|this \w+|\w+day)\b.*$", text, re.I)
        return m.group(0) if m else ""

    def act_schedule(self, ws: str, st: dict, text: str) -> list[dict]:
        now, tz = cust.now(), zone(self._tz_name(ws))
        provider = self._cal(ws)
        if not provider.connected():
            return [reply(self._calendar_problem(ws, provider), ("Connect calendar", "connect calendar"))]
        who, ask = self._who_for_meeting(ws, st, text, "Schedule a meeting")
        if ask:
            return ask
        w = parse(text, now.astimezone(tz))
        minutes = w.minutes or 30
        title = cal.title_for(who, text)
        try:
            if not w.at:  # a day or part of a day: offer real free slots to choose from
                window = w.window(tz) or (now, now + timedelta(days=5))
                slots = provider.free_slots(max(window[0], now), window[1], minutes, limit=3, now=now)
                if not slots:
                    return [reply(f"{provider.name} has no free {minutes}-minute slot in working hours then. "
                                  "Try another day.", ("Find a time", "When am I free next week?"))]
                lines = [f"## Pick a time for {title}",
                         (DEMO_TAG + " · " if provider.simulated else "") + f"Free in {provider.name}:", ""]
                lines += [f"- {span(s, e, tz, now)}" for s, e in slots]
                return [reply("\n".join(lines), *[(s.astimezone(tz).strftime("%a %H:%M"),
                              f"Schedule a meeting with {who['name']} on {s.astimezone(tz).date().isoformat()} at "
                              f"{s.astimezone(tz).strftime('%H:%M')} for {minutes} minutes") for s, _ in slots],
                              card="Choose a time")]
            start = datetime.combine(w.day, w.at, tz)
            end = start + timedelta(minutes=minutes)
            if start < now:
                return [reply("That time has already passed. Which day and time?")]
            clash = [b for b in provider.busy(start, end) if b[0] < end and start < b[1]]
        except cal.CalendarError as e:
            return [reply(self._calendar_problem(ws, provider, e))]
        if clash:
            slots = provider.free_slots(datetime.combine(start.date(), datetime.min.time(), tz),
                                        datetime.combine(start.date() + timedelta(days=1), datetime.min.time(), tz),
                                        minutes, limit=3, now=now)
            return [reply(f"You are busy at {span(start, end, tz, now)} in {provider.name}." +
                          (" Free that day:" if slots else " No free slot that day."),
                          *[(s.astimezone(tz).strftime("%a %H:%M"), f"Schedule a meeting with {who['name']} on "
                             f"{s.astimezone(tz).date().isoformat()} at {s.astimezone(tz).strftime('%H:%M')} for "
                             f"{minutes} minutes") for s, _ in slots], card="Choose a time" if slots else None)]
        draft = cal.Event(id="", title=title, start=start, end=end, customer=who["key"], attendees=[who["name"]],
                          location="Video meeting", source="demo" if provider.simulated else "google",
                          agenda=f"Scheduled with Lango for {who['name']}.")
        return self._propose(ws, st, "schedule", {"event": draft.to_dict()},
                             [f"## Confirm: new meeting", (DEMO_TAG if provider.simulated else
                              f"This will be added to your {provider.name}. Google will **not** send an invitation."),
                              "", f"- **{title}**", f"- {span(start, end, tz, now)} {self._tz_name(ws)}",
                              f"- With {who['name']} · {minutes} minutes", "", "I checked: that time is free."])

    def _find_event(self, ws, st, text, verb) -> tuple[cal.Event | None, list[dict] | None]:
        now, tz = cust.now(), zone(self._tz_name(ws))
        provider = self._cal(ws)
        m = re.search(r"\bevent ([\w-]{2,64})\b", text)
        if m:
            ev = provider.get(m.group(1))
            return (ev, None) if ev else (None, [reply("I could not find that meeting any more.")])
        found = cust.find(self.store, ws, text)
        customer = found[0] if len(found) == 1 else None
        events = [e for e in provider.events(now, now + timedelta(days=60)) if e.status != "cancelled"]
        if customer:
            events = [e for e in events if e.customer == customer["key"]]
        elif re.search(r"\bnext (meeting|call)\b", text, re.I) and events:
            events = events[:1]
        if not events:
            return None, [reply("I found no upcoming meeting" + (f" with {customer['name']}" if customer else "") +
                                f" in {provider.name}.")]
        if len(events) > 1:
            return None, [reply("Which meeting?", *[(f"{e.start.astimezone(tz).strftime('%a %d %b %H:%M')}",
                                                     f"{verb} event {e.id} {self._target_words(text)}".strip())
                                                    for e in events[:4]], card="Choose one")]
        return events[0], None

    @staticmethod
    def _target_words(text: str) -> str:
        m = re.search(r"\bto\b\s+(.+)$", text, re.I)
        return f"to {m.group(1)}" if m else ""

    def act_reschedule(self, ws: str, st: dict, text: str) -> list[dict]:
        now, tz = cust.now(), zone(self._tz_name(ws))
        provider = self._cal(ws)
        if not provider.connected():
            return [reply(self._calendar_problem(ws, provider), ("Connect calendar", "connect calendar"))]
        try:
            ev, ask = self._find_event(ws, st, text, "Move")
            if ask:
                return ask
            target = self._target_words(text)[3:] if self._target_words(text) else ""
            w = parse(target, now.astimezone(tz))
            if not w.found:
                return [reply(f"To when should I move **{ev.title}** ({nice(ev.start, tz, now)})? For example: "
                              f"`Move event {ev.id} to Friday at 2 PM`.")]
            minutes = int((ev.end - ev.start).total_seconds() // 60)
            if not w.at:
                window = w.window(tz)
                slots = provider.free_slots(max(window[0], now), window[1], minutes, limit=3, now=now)
                return [reply(f"Free {minutes}-minute slots then, for **{ev.title}**:",
                              *[(s.astimezone(tz).strftime("%a %H:%M"), f"Move event {ev.id} to "
                                 f"{s.astimezone(tz).date().isoformat()} at {s.astimezone(tz).strftime('%H:%M')}")
                                for s, _ in slots], card="Choose a time")] if slots else \
                    [reply("No free slot then. Try another day.")]
            start = datetime.combine(w.day, w.at, tz)
            end = start + timedelta(minutes=minutes)
            if start < now:
                return [reply("That time has already passed. Which day and time?")]
            clash = [b for b in provider.busy(start, end) if b[0] < end and start < b[1]
                     and not (b[0] == ev.start and b[1] == ev.end)]
        except cal.CalendarError as e:
            return [reply(self._calendar_problem(ws, provider, e))]
        if clash:
            return [reply(f"You are already busy at {span(start, end, tz, now)}. Pick another time.",
                          ("Find a time", "When am I free this week?"))]
        return self._propose(ws, st, "move", {"event_id": ev.id, "start": start.isoformat(), "end": end.isoformat()},
                             ["## Confirm: move meeting", DEMO_TAG if provider.simulated else
                              f"This changes the event in your {provider.name}. No notification is sent.", "",
                              f"- **{ev.title}**", f"- From {span(ev.start, ev.end, tz, now)}",
                              f"- To **{span(start, end, tz, now)}** {self._tz_name(ws)}", "", "I checked: the new time is free."])

    def act_cancel_meeting(self, ws: str, st: dict, text: str) -> list[dict]:
        now, tz = cust.now(), zone(self._tz_name(ws))
        provider = self._cal(ws)
        if not provider.connected():
            return [reply(self._calendar_problem(ws, provider), ("Connect calendar", "connect calendar"))]
        try:
            ev, ask = self._find_event(ws, st, text, "Cancel")
        except cal.CalendarError as e:
            return [reply(self._calendar_problem(ws, provider, e))]
        if ask:
            return ask
        return self._propose(ws, st, "cancel", {"event_id": ev.id},
                             ["## Confirm: cancel meeting", DEMO_TAG if provider.simulated else
                              f"This deletes the event from your {provider.name}. No notification is sent.", "",
                              f"- **{ev.title}** · {nice(ev.start, tz, now)}"
                              + (f" · {', '.join(ev.attendees[:3])}" if ev.attendees else "")])

    # ---------- confirmation of external changes ----------

    def _propose(self, ws: str, st: dict, kind: str, args: dict, lines: list[str]) -> list[dict]:
        pid = f"A-{secrets.token_hex(2).upper()}"
        st["proposal"] = {"id": pid, "kind": kind, "args": args, "created": cust.now().isoformat()}
        self.store.set_state(ws, st)
        return [reply("\n".join(lines) + f"\n\nNothing has changed yet. Confirm to go ahead ({pid}).",
                      ("Confirm", f"confirm {pid}"), ("Cancel", f"cancel {pid}"), card="Needs your approval")]

    def confirm_proposal(self, ws: str, st: dict, text: str) -> list[dict] | None:
        """`confirm A-1B2C` / `yes` runs the waiting change; `cancel A-1B2C` / `no` drops it. None when nothing waits
        or the message is not an answer."""
        p = st.get("proposal")
        low = " ".join(text.lower().split()).strip(" .!")
        m = re.match(r"^(confirm|yes|yes please|go ahead|do it|ok|okay|cancel|no|no thanks|don't|stop)"
                     r"(?:\s+(a-[0-9a-f]{4}))?$", low)
        if not m:
            return None
        if not p or (m.group(2) and m.group(2).upper() != p["id"]):
            return [reply("Nothing is waiting for your confirmation." if m.group(1) in ("confirm",) or m.group(2)
                          else "Okay.")] if (m.group(2) or m.group(1) == "confirm") else None
        st.pop("proposal", None)
        self.store.set_state(ws, st)
        if m.group(1) in ("cancel", "no", "no thanks", "don't", "stop"):
            return [reply(f"Cancelled ({p['id']}). Nothing was changed.")]
        if cust.now() - datetime.fromisoformat(p["created"]) > PROPOSAL_TTL:
            return [reply("That approval request expired (after 30 minutes). Ask again and I will check the calendar "
                          "again.")]
        return self._execute(ws, st, p)

    def _execute(self, ws: str, st: dict, p: dict) -> list[dict]:
        now, tz = cust.now(), zone(self._tz_name(ws))
        provider = self._cal(ws)
        sim = f"{DEMO_TAG} · " if provider.simulated else ""
        try:
            if p["kind"] == "disconnect":
                revoked = oauth.disconnect(self.store, ws)
                return [reply("Google Calendar is disconnected and its token was deleted here." +
                              (" Google confirmed the access was revoked." if revoked else
                               " Google did not confirm revoking it; you can remove Lango's access in your Google "
                               "account settings."))]
            if p["kind"] == "send_email":
                return self._send_now(ws, p)
            if p["kind"] == "schedule":
                d = p["args"]["event"]
                draft = cal.Event(**{**d, "start": datetime.fromisoformat(d["start"]), "end": datetime.fromisoformat(d["end"])})
                ev = provider.create(draft, key=p["id"])
                if not ev.customer:
                    ev.customer = draft.customer
                cal.save_ref(self.store, ws, ev, "created")
                return [self._done_reply(ws, ev, "Scheduled", provider, tz, now)]
            if p["kind"] == "move":
                a = p["args"]
                ev = provider.move(a["event_id"], datetime.fromisoformat(a["start"]), datetime.fromisoformat(a["end"]))
                cal.save_ref(self.store, ws, ev, "moved")
                return [self._done_reply(ws, ev, "Moved", provider, tz, now)]
            if p["kind"] == "cancel":
                ev = provider.cancel(p["args"]["event_id"])
                cal.save_ref(self.store, ws, ev, "cancelled")
                return [reply(f"{sim}✅ **Cancelled in {provider.name}:** {ev.title} ({nice(ev.start, tz, now)}). "
                              "Verified: it no longer appears in your calendar.", ("Meetings", "Show my meetings this week"))]
        except cal.CalendarError as e:
            return [reply(f"⚠️ Not done: {e} Nothing else was changed.")]
        return [reply("I could not carry that out.")]

    def _done_reply(self, ws, ev, verb, provider, tz, now) -> dict:
        who = cust.get(self.store, ws, ev.customer) if ev.customer else None
        sim = f"{DEMO_TAG} · " if provider.simulated else ""
        buttons = ([("Prepare", f"Prepare me for {who['name'].split()[0]}'s meeting"),
                    ("Practise", f"Train me for {who['name'].split()[0]}")] if who else []) + [
            ("Meetings", "Show my meetings this week")]
        return reply(f"{sim}✅ **{verb} and verified in {provider.name}:** {ev.title}, "
                     f"{span(ev.start, ev.end, tz, now)} {self._tz_name(ws)}. "
                     f"I read it back from the calendar after the change.", *buttons, card="What next?")

    # ---------- customer memory ----------

    def act_timeline(self, ws: str, st: dict, text: str) -> list[dict]:
        customer, ask = self._customer(ws, st, text, "What happened with")
        if not customer:
            return ask
        self._remember(ws, st, customer)
        now, tz = cust.now(), zone(self._tz_name(ws))
        key, first = customer["key"], customer["name"].split()[0]
        items = []  # (iso, line)
        calls = self._my_calls(ws, customer)
        for c in calls:
            a = c["analysis"]
            issue = a["top3"][0]["title"] if a.get("top3") else ""
            items.append((c["created_at"], f"📞 **{c.get('title') or c['kind'].capitalize()}** ({c['id']}) · average "
                                           f"{a.get('avg')}/5" + (f" · main issue: {issue}" if issue else "")))
        provider = self._cal(ws)
        upcoming = []
        try:
            if provider.connected():
                evs = provider.events(now - timedelta(days=90), now + timedelta(days=60))
                for e in evs:
                    if e.customer == key and e.status != "cancelled" and not e.call_id:
                        (upcoming if e.end > now else items).append(
                            e if e.end > now else (e.start.isoformat(), f"📅 Meeting: {e.title}"))
        except cal.CalendarError:
            pass
        for e in cust.emails_for(self.store, ws, customer):
            items.append((e.get("at", ""), f"✉️ Email {'from' if e.get('from_customer') else 'about'}: "
                                           f"{e.get('subject') or e.get('thread', '')}"))
        for t in cust.commitments(self.store, ws, customer):
            items.append((t.get("made_at") or t["created_at"], f"🤝 You promised: {t['text']} ({t['id']}, "
                                                               f"{views.due_text(t, now.date()).replace('**', '')})"))
        for d in self.store.list_records(ws, "draft"):
            if d.get("customer") == key:
                items.append((d.get("saved_at", ""), f"📝 Follow-up draft {d['id']} ({d.get('status', 'draft')}, not sent)"))
        r = self.store.get_record(ws, "research", key)
        if r:
            items.append((r.get("created_at", ""), "🔎 Customer research report"))
        for p in self.store.list_practices(ws):
            if p.get("customer_key") == key:
                ev = p.get("evaluation") or {}
                items.append((p.get("ended_at") or p.get("created_at", ""), f"🎭 Practice ({p['id']})" +
                              (f" · {ev.get('score')}/5" if ev.get("score") else "")))
        for ref in self.store.list_records(ws, "event_ref"):
            if ref.get("customer") == key:
                items.append((ref.get("saved_at", ""), f"📅 Meeting {ref.get('action', 'saved')} through Lango: "
                              f"{ref.get('title')}, {span(datetime.fromisoformat(ref['start']), datetime.fromisoformat(ref['end']), tz)}"))
        for n in self.store.list_records(ws, "note"):
            if n.get("customer") == key:
                items.append((n.get("saved_at", ""), f"🗒 Note: {n['text']}"))
        items = sorted([i for i in items if i[0]], key=lambda i: i[0], reverse=True)
        promises = self._open_promises(ws, key)
        late = [t for t in promises if cust.due_state(t)[0] == "overdue"]
        questions = [q for c in calls for q in c["analysis"].get("unanswered") or []]
        concerns = [o for c in calls for o in (c["analysis"].get("customer") or {}).get("objections") or []]
        head = [f"## {customer['name']}" + (f" · {customer.get('company')}" if customer.get("company") else "")]
        if demo.is_demo(ws):
            head.append(DEMO_TAG)
        contacts = [c["created_at"] for c in calls] + [e.get("at", "") for e in cust.emails_for(self.store, ws, customer)]
        last = max((c for c in contacts if c and c <= now.isoformat()), default=None)
        status = [f"**Next meeting:** {upcoming[0].title}, {nice(upcoming[0].start, tz, now)}" if upcoming else
                  "**Next meeting:** none booked",
                  f"**Last contact:** {cust.nice_date(last)}" if last else "",
                  f"**Open promises:** {len(promises)}" + (f" ({len(late)} overdue)" if late else ""),
                  f"**Questions still open:** {len(questions)}" if questions else ""]
        out = head + [" · ".join(s for s in status if s), ""]
        if concerns:
            out += ["### What they keep raising"] + [f"- {o['point']}: {views.said(o['ev'])}" if o.get("ev") else
                                                      f"- {o.get('point', '')}" for o in concerns[:3]] + [""]
        out += ["### Timeline (newest first)"] + [f"- {cust.nice_date(i[0])} · {i[1]}" for i in items[:12]]
        if late:
            out += ["", f"**▶ Next:** deliver “{late[0]['text']}” (overdue). `Create follow-up drafts for {first}`."]
        elif upcoming:
            out += ["", f"**▶ Next:** prepare for {upcoming[0].title}. `Prepare me for {first}'s meeting`."]
        return [reply("\n".join(out), ("Prepare", f"Prepare me for {first}'s meeting"),
                      ("Draft follow-up", f"Create follow-up drafts for {first}"), ("Practise", f"Train me for {first}"),
                      ("Schedule", f"Schedule a meeting with {first} next week"), card=customer["name"])]

    def act_promises(self, ws: str, st: dict, text: str) -> list[dict]:
        found = cust.find(self.store, ws, text)
        if len(found) != 1:
            return self.act_missed(ws, st)
        customer = found[0]
        self._remember(ws, st, customer)
        now = cust.now()
        mine = cust.commitments(self.store, ws, customer)
        theirs = cust.customer_promises(self.store, ws, customer)
        out = [f"## Promises with {customer['name']}"] + ([DEMO_TAG] if demo.is_demo(ws) else []) + ["", "### What you promised"]
        out += [views.promise_line(t, now.date()) for t in mine] or ["- No promise of yours is recorded."]
        out += ["", f"### What {customer['name'].split()[0]} promised (what you are waiting for)"]
        out += [f"- {p['what']} ({p['call']}, {cust.nice_date(p['at'])}): {views.said({**p['ev'], 'call': p['call'], 'at': p['at']})}"
                for p in theirs] or ["- Nothing recorded."]
        first = customer["name"].split()[0]
        return [reply("\n".join(out), ("Draft follow-up", f"Create follow-up drafts for {first}"),
                      ("Timeline", f"What happened with {first}?"), card="What next?")]

    def act_note(self, ws: str, st: dict, text: str) -> list[dict]:
        body = re.sub(r"^\s*(?:add a |save a |make a )?note(?:\s+(?:for|about|on)\s+[^:]{1,60})?\s*:?\s*", "", text,
                      flags=re.I).strip()
        customer, ask = self._customer(ws, st, text, "Note for", fallback=False)
        if not customer:
            return ask
        if len(body) < 3:
            return [reply(f"What should the note for {customer['name']} say? For example: "
                          f"`Note for {customer['name'].split()[0]}: prefers calls after 2 PM`.")]
        nid = f"N-{secrets.token_hex(2).upper()}"
        self.store.put_record(ws, "note", nid, {"customer": customer["key"], "text": body[:500]})
        saved = self.store.get_record(ws, "note", nid)
        return [reply(f"🗒 Saved note **{nid}** on {customer['name']}'s timeline: {saved['text']}",
                      ("Timeline", f"What happened with {customer['name'].split()[0]}?"))]

    def act_task(self, ws: str, st: dict, text: str) -> list[dict]:
        body = re.sub(r"^\s*(?:please\s+)?(?:add|create|make)\s+(?:a\s+)?(?:follow-up\s+)?(?:task|reminder)\s*:?\s*(?:to\s+)?|"
                      r"^\s*remind me to\s+", "", text, flags=re.I).strip()
        if len(body) < 4:
            return [reply("What is the task? For example: `Add a task: send Jordan the case study by Friday`.")]
        found = cust.find(self.store, ws, body)
        customer = found[0] if len(found) == 1 else None
        now, tz = cust.now(), zone(self._tz_name(ws))
        w = parse(body, now.astimezone(tz))
        due = w.day or w.start_day
        me = self._me(ws) or {}
        t = self.store.add_task(ws, body[:240], employee=me.get("key"), employee_name=me.get("name", ""),
                                when=due.isoformat() if due else "", kind="follow-up",
                                extra={"customer": customer["key"] if customer else None,
                                       "due": due.isoformat() if due else None, "made_at": now.isoformat()})
        saved = next((x for x in self.store.list_tasks(ws) if x["id"] == t["id"]), None)
        if not saved:
            return [reply("⚠️ The task could not be saved.")]
        return [reply(f"✅ Saved task **{t['id']}**: {saved['text']}" + (f" · due {cust.nice_date(saved['due'])}"
                                                                       if saved.get("due") else " · no date") +
                      (f" · {customer['name']}" if customer else "") +
                      ". It is a task in Lango: no notification will be sent.",
                      ("Follow-ups", "Manage my follow-ups"), (f"Mark done", f"done {t['id']}"))]

    def act_connect(self, ws: str, st: dict) -> list[dict]:
        if demo.is_demo(ws):
            return [reply("The demo uses a simulated calendar and inbox, so nothing is connected here. For your real "
                          "Google Calendar and Gmail: `my workspace`, then `connect google`.",
                          ("My workspace", "my workspace"))]
        if oauth.is_connected(self.store, ws) and oauth.has(self.store, ws, "mail"):
            info = oauth.connection(self.store, ws) or {}
            return [reply(f"Google Calendar and Gmail are connected (since {info.get('connected_at')}).",
                          ("Meetings", "Show my meetings this week"), ("Disconnect", "disconnect calendar"))]
        try:
            link = oauth.connect_link(self.store, ws)
        except oauth.OAuthError as e:
            return [reply(f"📅 {e}\n\nThe steps are in `docs/CALENDAR_SETUP.md` (a Google Cloud OAuth client, its "
                          "redirect address, and an encryption key for stored tokens).")]
        return [reply("🔗 **Connect Google (Calendar and Gmail)**\n"
                      f"Sign in here: {link}\n"
                      "Works once, for 15 minutes. You choose what to allow. Nothing is booked, changed or sent "
                      "without your confirmation.")]

    def act_disconnect(self, ws: str, st: dict) -> list[dict]:
        if not oauth.connection(self.store, ws):
            return [reply("Google is not connected in this workspace.")]
        return self._propose(ws, st, "disconnect", {}, ["## Confirm: disconnect Google (Calendar and Gmail)",
                                                         "Lango will revoke its access at Google and delete the "
                                                         "stored token. Your calendar itself is not changed."])

    # ---------- email ----------

    def act_inbox(self, ws: str, st: dict, text: str) -> list[dict]:
        box = mail.provider_for(self.store, ws)
        if not box.connected():
            return [reply("✉️ Email is not connected. Say `connect email` to connect Gmail (read, drafts, and "
                          "sending only after you confirm).", ("Connect email", "connect email"))]
        found = cust.find(self.store, ws, text)
        who = found[0] if len(found) == 1 else None
        query = (who.get("email") or who["name"]) if who else ("" if box.simulated else "in:inbox")
        if who and not box.simulated:
            query = f"from:{who['email']} OR to:{who['email']}" if who.get("email") else f'"{who["name"]}"'
        try:
            msgs = box.search(query if not box.simulated or who else "", limit=5)
        except mail.MailError as e:
            return [reply(f"⚠️ {e}")]
        head = f"✉️ **{'Emails with ' + who['name'] if who else 'Latest emails'}**" + (" · 🧪 simulated" if box.simulated else "")
        lines = [head] + [f"• {views.when_short(m['date'], cust.today()) if re.match(r'^\d{4}-', m['date'] or '') else m['date'][:16]}"
                          f" · {m['from'][:40]} · {m['subject'][:70]}" for m in msgs] or [head, "No emails found."]
        if who:
            self._remember(ws, st, who)
        first = who["name"].split()[0] if who else ""
        return [reply("\n".join(lines), *([("Draft reply", f"Create follow-up drafts for {first}"),
                                            ("Timeline", f"What happened with {first}?")] if who else []))]

    def act_set_email(self, ws: str, st: dict, text: str) -> list[dict]:
        m = re.search(r"([\w.+-]+@[\w-]+(?:\.[\w-]+)+)", text)
        found = cust.find(self.store, ws, text.replace(m.group(1), "") if m else text)
        if not m or len(found) != 1:
            return [reply("Say it like this: `email for Jordan: jordan@example.com`.")]
        c = found[0]
        rec = self.store.get_record(ws, "customer", c["key"]) or {k: v for k, v in c.items() if k != "derived"}
        self.store.put_record(ws, "customer", c["key"], {**rec, "email": m.group(1)})
        return [reply(f"Saved: {c['name']} · {m.group(1)}.", ("Draft follow-up", f"Create follow-up drafts for {c['name'].split()[0]}"))]

    def act_send(self, ws: str, st: dict, text: str) -> list[dict]:
        box = mail.provider_for(self.store, ws)
        if not box.connected():
            return [reply("✉️ Email is not connected, so I cannot send. Say `connect email`, or copy the draft and "
                          "send it yourself.", ("Connect email", "connect email"))]
        m = re.search(r"\b(d-[0-9a-f]{4})\b", text, re.I)
        drafts = [d for d in self.store.list_records(ws, "draft") if d.get("status") in ("draft", "approved")]
        if m:
            d = self.store.get_record(ws, "draft", m.group(1).upper())
        else:
            found = cust.find(self.store, ws, text)
            mine = [d for d in drafts if found and d.get("customer") == found[0]["key"]] if len(found) == 1 else drafts
            d = mine[-1] if mine else None
        if not d:
            return [reply("There is no follow-up draft to send yet.", ("Write drafts", "Create follow-up drafts"))]
        if d.get("status") == "sent":
            return [reply(f"Draft {d['id']} was already sent ({d.get('sent_at', '')[:16]}). Nothing was sent again.")]
        c = cust.get(self.store, ws, d.get("customer", "")) or {}
        to = d.get("to") or c.get("email") or ""
        if not mail.valid_address(to):
            first = (c.get("name") or d.get("name", "them")).split()[0]
            return [reply(f"I need {first}'s email address first: `email for {first}: name@company.com`.")]
        return self._propose(ws, st, "send_email", {"draft_id": d["id"], "to": to},
                             [f"## Confirm: send email" + (" · 🧪 simulated" if box.simulated else ""),
                              f"**To:** {to}  \n**Subject:** {d.get('subject', '')}", "",
                              views._cut(d.get("body", ""), 420)])

    def _send_now(self, ws: str, p: dict) -> list[dict]:
        box = mail.provider_for(self.store, ws)
        d = self.store.get_record(ws, "draft", p["args"]["draft_id"])
        if not d or d.get("status") == "sent":
            return [reply("That draft was already sent or no longer exists. Nothing was sent.")]
        try:
            sent = box.send(p["args"]["to"], d.get("subject", ""), d.get("body", ""))
        except mail.MailError as e:
            return [reply(f"⚠️ Not sent: {e}")]
        self.store.put_record(ws, "draft", d["id"], {**d, "status": "sent", "sent_at": cust.now().isoformat(),
                                                     "message_id": sent["id"], "sent_to": sent["to"]})
        covers = d.get("covers") or []
        return [reply(("🧪 Simulated: " if box.simulated else "") + f"✅ **Sent to {sent['to']}** and verified in "
                      f"{box.name}." + (f" Mark the promise as kept? `done {covers[0]}`" if covers else ""),
                      *([("Mark kept", f"done {covers[0]}")] if covers else []), ("My day", "my day"))]

    def act_timezone(self, ws: str, st: dict, text: str) -> list[dict]:
        m = re.search(r"([A-Za-z]+/[A-Za-z_]+(?:/[A-Za-z_]+)?|UTC)\b", text)
        if not m or zone(m.group(1)).key != m.group(1):
            return [reply(f"Your time zone is **{self._tz_name(ws)}**. To change it: `timezone Europe/London` "
                          "(an IANA zone name).")]
        st["tz"] = m.group(1)
        self.store.set_state(ws, st)
        return [reply(f"Time zone set to **{m.group(1)}**. Meeting times are shown in it from now on.")]
