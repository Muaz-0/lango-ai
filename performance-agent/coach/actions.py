"""The judge-facing actions: analyse my calls, research a customer, prepare a meeting, train for a customer, hear my
mistakes, Communication DNA, follow-ups, drafts and the weekly review.

Each action works on one workspace (`ws`): the sender's private demo copy or their own records. The same code serves
both, so the demo shows exactly what a real workspace would."""
from __future__ import annotations

import re
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

from . import demo_content
from . import customers as cust
from . import demo, insights, integrations, intents, report, research, views
from .analysis import build_scenario, difficulty_for, persona_scenario, topic_for
from .llm import LLMError, ask_json
from . import prompts
from .rubrics import criterion, dept_label
from .store import now_iso
from .trends import employee_trend


# Every line the practice customer says ends with these, so nobody has to remember a command mid-conversation.
PRACTICE_BUTTONS = (("Hint", "hint"), ("End + feedback", "end"), ("Quit", "quit"))
YOUR_TURN = "Your turn: say or type your reply"


# ASI:One gives every button in a card the same width and cuts off what does not fit: with four buttons about
# 15 characters show. So a card carries at most four buttons, each labelled in 15 characters or fewer.
MAX_BUTTONS = 4
MAX_LABEL = 15
_SHORT = {
    "understand my performance": "My performance", "discover my mistakes": "My mistakes",
    "build my practice plan": "Practice plan", "practice with a customer": "Role-play",
    "analyze a sample call": "Sample call", "see how it works": "How it works",
    "create follow-up drafts": "Write drafts", "research all customers": "Research all",
    "practise my weakness": "Weakest skill", "prepare my customers": "Next week",
    "end and get feedback": "End + feedback", "end practice and get feedback": "End + feedback",
    "manage my follow-ups": "Follow-ups", "analyze this sample": "Analyze it", "use the demo calls": "Demo calls",
    "missed commitments": "Missed promises", "prepare my meeting": "Meeting brief", "start guided demo": "Guided demo",
    "communication dna": "My DNA", "analyze my calls": "Analyze calls", "show my progress": "My progress",
    "follow-up drafts": "Drafts", "improvement plan": "Improve plan", "hear my mistakes": "Hear mistakes",
    "practise again": "Again", "practice again": "Again", "back to the demo": "Back to demo",
    "what i can do instead": "Alternatives", "analyze my week": "My week", "open the demo": "Open demo",
    "connect calendar": "Link calendar",
}


def short_label(label: str) -> str:
    """A button label that fits: known long labels get a short form, emoji are dropped, "Train me for Jordan"
    becomes "Train: Jordan", "Mark T-1A2B done" becomes "Done T-1A2B", and anything still too long is cut at a
    word with an ellipsis."""
    text = re.sub(r"[^\w\s:+#'’&.,!?()/-]", "", label).strip()
    low = text.lower()
    if low in _SHORT:
        return _SHORT[low]
    m = re.match(r"^(?:train me for|practi[cs]e with)\s+(.+)$", text, re.I)
    if m:
        text = f"Train: {m.group(1)}"
    m = re.match(r"^mark (t-[0-9a-f]{4}) done$", text, re.I)
    if m:
        text = f"Done {m.group(1).upper()}"
    m = re.match(r"^open (.+)$", text, re.I)
    if m:
        text = m.group(1)
    if len(text) <= MAX_LABEL:
        return text
    cut = text[:MAX_LABEL - 1].rsplit(" ", 1)[0].rstrip(":,·-")
    return (cut or text[:MAX_LABEL - 1]) + "…"


def reply(text: str, *buttons: tuple[str, str], card: str | None = None) -> dict:
    """One message. `buttons` are shortcuts for typed commands. Chat clients that support cards (ASI:One) show
    buttons only inside a card, so a message with buttons always gets one ("What next?" unless a title is given).
    The text always works on its own; the buttons are short so they fit, and what they send is unchanged."""
    buttons = buttons[:MAX_BUTTONS]
    return {"text": text, "card": card or ("What next?" if buttons else None),
            "buttons": [{"label": short_label(label), "send": send} for label, send in buttons]}


class JudgeActions:
    store: object
    llm: object

    # ---------- who and what ----------

    def _me(self, ws: str) -> dict | None:
        """The employee this workspace is about: the saved profile (demo), otherwise whoever made the latest call."""
        rec = self.store.get_record(ws, "employee", "me")
        if rec:
            return {"name": rec["name"], "key": cust.key_of(rec["name"]), **rec}
        calls = self.store.list_calls(ws)
        return {"name": calls[-1]["employee"], "key": calls[-1]["employee_key"]} if calls else None

    def _my_calls(self, ws: str, customer: dict | None = None) -> list[dict]:
        me = self._me(ws)
        if not me:
            return []
        return [c for c in self.store.list_calls(ws, me["key"])
                if not customer or cust.key_of(c["customer"]) == customer["key"]]

    def _empty(self, ws: str, what: str) -> list[dict]:
        if demo.is_demo(ws):
            return [reply(f"The demo has nothing saved for {what}. `reset my demo` rebuilds it.")]
        return [reply(f"Your own workspace has no saved conversations yet, so there is nothing for {what}.\n\n"
                      f"Paste a call transcript to start (`help` shows the format), or type `demo` to try this "
                      f"with the demo workspace.", ("Open the demo", "demo"), ("Help", "help"))]

    def _customer(self, ws: str, st: dict, text: str, action: str, fallback: bool = True
                  ) -> tuple[dict | None, list[dict] | None]:
        """The customer a message is about. Returns (customer, None) or (None, the question to send back)."""
        found = cust.find(self.store, ws, text)
        if len(found) == 1:
            return found[0], None
        people = cust.directory(self.store, ws)
        if len(found) > 1:
            return None, [reply("Which customer do you mean?",
                                *[(c["name"], f"{action} {c['name']}") for c in found[:4]], card="Choose one")]
        if fallback:
            nxt = self._upcoming_meetings(ws)
            last = cust.get(self.store, ws, st.get("last_customer", ""))
            if re.search(r"\b(this|that|the) (company|customer|client)\b|\bthem\b", text, re.I) and last:
                return last, None
            if nxt and cust.get(self.store, ws, nxt[0]["customer"]):
                return cust.get(self.store, ws, nxt[0]["customer"]), None
            if last:
                return last, None
            if len(people) == 1:
                return people[0], None
        if not people:
            return None, self._empty(ws, "that")
        return None, [reply(f"Which customer? You have: {', '.join(c['name'] for c in people[:8])}.",
                            *[(c["name"], f"{action} {c['name']}") for c in people[:4]], card="Choose one")]

    def _remember(self, ws: str, st: dict, customer: dict | None) -> None:
        if customer and st.get("last_customer") != customer["key"]:
            st["last_customer"] = customer["key"]
            self.store.set_state(ws, st)

    def _trends(self, calls: list[dict]) -> list[dict]:
        out = []
        for dept in sorted({c["department"] for c in calls}):
            same = [c for c in calls if c["department"] == dept]
            out.append({**employee_trend(same, dept), "who": same[-1]["employee"], "dept": dept_label(dept),
                        "latest_at": cust.day_of(same[-1]["created_at"])})
        return out

    # ---------- welcome, demo, guide ----------

    def welcome_reply(self, is_demo: bool = True) -> dict:
        return {**reply(views.welcome(is_demo), *views.WELCOME_BUTTONS, card="Choose where to start"), "home": True}

    def act_sample(self) -> list[dict]:
        """A call transcript to copy, so nobody has to guess what to send."""
        return [reply("## A sample call to try\nSend it as it is, or change it. The first line names the department "
                      "(`analyze sales` or `analyze service`), `Employee:` and `Customer:` name the people, and each "
                      "line after `Transcript:` is one turn. Time stamps are optional. Your own calls work the same "
                      "way and are saved in your own workspace, never in the demo.\n\n```\n"
                      + demo_content.SAMPLE_CALL + "\n```",
                      ("Analyze this sample", "Analyze a sample call"), ("Use the demo calls", "Analyze my calls"),
                      card="Try it")]

    def act_outside(self, ws: str) -> list[dict]:
        """Requests this coach does not serve (job interviews, general English). Say so, and offer the nearest
        thing that really exists."""
        who = self._first_name(ws) if cust.directory(self.store, ws) else ""
        train = f"Train me for {who}" if who else "Practice my biggest weakness"
        return [reply("That is outside what I do. I coach **customer conversations** in sales and customer service. "
                      "I do not run job-interview practice, and I do not teach general English, vocabulary, grammar "
                      "or pronunciation.\n\nThe closest things I can really do:\n"
                      f"- `{train}`: rehearse a customer conversation with me playing the customer.\n"
                      "- `Hear my mistakes`: your weakest moments in customer calls, each with a better way to "
                      "say it.\n- `Build my practice plan`: what to work on first, from your own conversations.",
                      (train, train), ("Hear my mistakes", "Hear my mistakes"),
                      ("Build my practice plan", "Build my practice plan"), card="What I can do instead")]

    def menu_reply(self, ws: str, full: bool = False) -> dict:
        is_demo = demo.is_demo(ws)
        first = self._first_name(ws)
        return reply(views.help_view(is_demo) if full else views.menu_short(is_demo),
                     ("My day", "my day"), ("Prepare next", "Prepare me for my next meeting"),
                     ("Sample call", "Analyze a sample call"), ("My report", "send my performance report"),
                     card="Try one") | {"home": True}

    def _first_name(self, ws: str) -> str:
        nxt = cust.meetings(self.store, ws)
        people = cust.directory(self.store, ws)
        c = (cust.get(self.store, ws, nxt[0]["customer"]) if nxt else None) or (people[0] if people else None)
        return c["name"].split()[0] if c else "Jordan"

    def act_demo(self, ws: str, st: dict) -> list[dict]:
        now = cust.today()
        open_p = [t for t in cust.commitments(self.store, ws) if t["status"] != "done"]
        return [reply(views.demo_overview(self._me(ws), cust.directory(self.store, ws), self._my_calls(ws),
                                          cust.meetings(self.store, ws), len(open_p), now),
                      ("Analyze my calls", "Analyze my calls"), ("Start guided demo", "start guided demo"),
                      ("Research Jordan", "Research Jordan"), ("Train me for Jordan", "Train me for Jordan"),
                      card="Start here")]

    def act_guide(self, ws: str, st: dict) -> list[dict]:
        st["guide"] = 0
        self.store.set_state(ws, st)
        steps = "\n".join(f"{n}. `{cmd}`" for n, (_, cmd, _) in enumerate(views.GUIDE, 1))
        return [reply(f"## Guided demo · {len(views.GUIDE)} steps, about 3 minutes\n{demo.LABEL}\n\nYou are Riley "
                      f"Carter. In two days you meet Jordan Lee. Prepare, rehearse, follow up, book the next meeting, "
                      f"then see what changed.\n\n{views.guide_line(0)}",
                      (views.GUIDE[0][1], views.GUIDE[0][1]), card="Step 1")]

    def guide_after(self, ws: str, intent: str, replies: list[dict]) -> list[dict]:
        """While the guided demo is on, the reply to the expected step ends with the next step."""
        st = self.store.get_state(ws)
        step = st.get("guide")
        if step is None or step >= len(views.GUIDE) or views.GUIDE[step][0] != intent or not replies:
            return replies
        st["guide"] = step + 1
        if st["guide"] >= len(views.GUIDE):
            st.pop("guide")
        self.store.set_state(ws, st)
        nxt = views.GUIDE[step + 1][1] if step + 1 < len(views.GUIDE) else None
        last = replies[-1]
        replies[-1] = reply(last["text"] + "\n\n" + views.guide_line(step + 1),
                            *([(nxt, nxt)] if nxt else [("Reset my demo", "reset my demo")]),
                            *[(b["label"], b["send"]) for b in last["buttons"] if b["send"] != nxt][:3],
                            card=f"Guided demo: step {step + 2}" if nxt else "Guided demo complete")
        return replies

    # ---------- 1. analyse my calls ----------

    def _patterns(self, ws: str, scope: str, calls: list[dict], refresh: bool = False) -> tuple[dict | None, str]:
        """Saved patterns for exactly these conversations, or a fresh run. Returns (patterns, note)."""
        ids = [c["id"] for c in calls]
        saved = self.store.get_record(ws, "patterns", scope)
        if saved and saved["calls"] == ids and not refresh:
            return saved, "saved"
        try:
            found = insights.find_patterns(self.llm, calls)
        except LLMError:
            return None, "failed"
        self.store.put_record(ws, "patterns", scope, found)
        return found, "fresh"

    def act_calls(self, ws: str, st: dict, text: str) -> list[dict]:
        customer = None
        found = cust.find(self.store, ws, text)
        if len(found) > 1:
            return [reply("Which customer do you mean?",
                          *[(c["name"], f"Analyze my previous calls with {c['name']}") for c in found[:4]],
                          card="Choose one")]
        if found:
            customer = found[0]
        calls = self._my_calls(ws, customer)
        period = ""
        now = cust.today()
        if re.search(r"\b(this|the|past|last) week\b", text, re.I):
            calls = [c for c in calls if (now - cust.day_of(c["created_at"])).days <= 6]
            period = "this week"
        if not calls:
            if customer or period:
                return [reply(f"No saved conversation" + (f" with {customer['name']}" if customer else "")
                              + (" in the last seven days" if period else "") + ".",
                              ("Analyze my calls", "Analyze my calls"))]
            return self._empty(ws, "a call analysis")
        scope = (customer["key"] if customer else "all") + ("/week" if period else "")
        patterns, how = self._patterns(ws, scope, calls) if len(calls) >= 2 else (None, "")
        me = self._me(ws)
        note = ""
        if demo.is_demo(ws):
            note = ("*The scores for these demo conversations were produced by Lango's analysis engine when the "
                    "demo was built and are loaded from saved results.*")
        if how == "failed":
            note += " *The pattern search could not be completed just now, so this view is counted from the saved scores.*"
        promises = cust.commitments(self.store, ws, customer)
        self._remember(ws, st, customer)
        first = customer["name"].split()[0] if customer else self._first_name(ws)
        if not re.search(r"\bfull\b|\bin detail\b|\bdetails?\b", text, re.I):
            return [reply(views.calls_short(calls, patterns, insights.weak_spots(calls), demo.is_demo(ws), customer),
                          ("Practise #1", "Practice my biggest weakness"),
                          ("Full analysis", "Analyze my calls in full" if not customer
                           else f"Analyze my calls with {first} in full"),
                          ("My report", "send my performance report"), ("Hear mistakes", "Hear my mistakes"),
                          card="What next?")]
        return [reply(views.calls_view(calls, patterns, insights.weak_spots(calls), promises, now, demo.is_demo(ws),
                                       customer, period, me["name"], note.strip(), first),
                      (f"Train me for {first}", f"Train me for {first}"), ("Hear my mistakes", "Hear my mistakes"),
                      (f"Research {first}", f"Research {first}"), ("Communication DNA", "Show my Communication DNA"),
                      card="What next?")]

    # ---------- 2. research ----------

    def _research_one(self, ws: str, customer: dict, refresh: bool) -> tuple[dict, bool]:
        saved = self.store.get_record(ws, "research", customer["key"])
        if saved and not refresh:
            return saved, True
        report = research.run(self.llm, customer, self._my_calls(ws, customer),
                              cust.emails_for(self.store, ws, customer), cust.product(self.store, ws))
        return self.store.put_record(ws, "research", customer["key"], report), False

    def act_research(self, ws: str, st: dict, text: str) -> list[dict]:
        refresh = bool(re.match(r"^\W*(refresh|redo|rerun|update)\b", text, re.I))
        is_demo = demo.is_demo(ws)
        people = cust.directory(self.store, ws)
        if re.search(r"\b(all|every|each)\b.*\bcustomers?\b|\bmy customers\b", text, re.I):
            if not people:
                return self._empty(ws, "customer research")

            def one(c):
                try:
                    return c, self._research_one(ws, c, refresh)[0], ""
                except (LLMError, research.ResearchError) as e:
                    return c, None, str(e)

            with ThreadPoolExecutor(max_workers=3) as pool:
                rows = list(pool.map(one, people[:6]))
            return [reply(views.research_batch_view(rows, is_demo),
                          *[(f"Research {c['name'].split()[0]}", f"Research {c['name']}") for c, r, _ in rows if r][:3],
                          ("Prepare my customers", "Prepare all my customers for next week"), card="Open a report")]
        customer, ask = self._customer(ws, st, text, "Research", fallback=bool(
            re.search(r"\b(this|that|the) (company|customer|client)\b|\bnext meeting\b", text, re.I)))
        if not customer:
            named = self._named_target(text)
            if named and is_demo:
                return [reply(f"“{named}” is not one of the demo customers. In the demo I can research "
                              f"{', '.join(c['name'] for c in people)}, using simulated sources.\n\nTo research a "
                              f"real company, switch to `my workspace`. That needs live web search, which is "
                              f"{'configured' if research.live_provider().configured else 'not configured here (`integrations` explains how)'}.",
                              *[(f"Research {c['name'].split()[0]}", f"Research {c['name']}") for c in people[:3]],
                              card="Demo customers")]
            if named and not is_demo:
                customer = {"key": cust.key_of(named), "name": named, "company": named, "department": "sales"}
                if research.live_provider().configured:
                    self.store.put_record(ws, "customer", customer["key"], customer)
                else:
                    return [reply(f"I cannot research “{named}”: live web search is not configured in this "
                                  f"installation, and I will not make up facts about a company. `integrations` "
                                  f"shows how to add it. If you save a conversation with them, I can still build a "
                                  f"report from what they told you.", ("Integrations", "integrations"),
                                  ("Open the demo", "demo"))]
            else:
                return ask
        m = re.search(r"\b(?:at|from|of)\s+([A-Z][\w&.'’ -]{2,60})$", text.strip(" .?!"))
        if m and not customer.get("company") and not is_demo:
            customer = {**customer, "company": m.group(1).strip()}
            self.store.put_record(ws, "customer", customer["key"], {k: v for k, v in customer.items() if k != "derived"})
        try:
            report, saved = self._research_one(ws, customer, refresh)
        except research.ResearchError as e:
            return [reply(f"⚠️ The research could not be completed: {e}\n\nNothing was saved and no facts were "
                          f"made up. Reply `retry` to try again.", ("Retry", "retry"))]
        self._remember(ws, st, customer)
        product = cust.product(self.store, ws) or {}
        first = customer["name"].split()[0]
        if not re.search(r"\bfull\b", text, re.I):
            return [reply(views.research_short(report, customer, demo.is_demo(ws)),
                          ("Prepare", f"Prepare me for {first}'s meeting"), ("Full research", f"full research {first}"),
                          ("Rehearse", f"Train me for {first}"), card="What next?")]
        return [reply(views.research_view(report, customer, cust.commitments(self.store, ws, customer),
                                          cust.customer_promises(self.store, ws, customer), cust.today(),
                                          product.get("name", ""), saved),
                      ("Prepare my meeting", f"Prepare me for {first}'s meeting"),
                      (f"Train me for {first}", f"Train me for {first}"),
                      ("Follow-up drafts", "Create follow-up drafts"), card="What next?")]

    @staticmethod
    def _named_target(text: str) -> str:
        m = re.search(r"\bresearch\s+(.+?)(?:\s+(?:before|for|ahead of)\b.*)?$", text.strip(" .?!"), re.I)
        name = (m.group(1) if m else "").strip(" .?!\"'`")
        name = re.sub(r"^(?:the company|company|customer)\s+", "", name, flags=re.I)
        return name if 2 <= len(name) <= 60 and not re.match(r"^(all|my|every|them|it|this|that)\b", name, re.I) else ""

    # ---------- 3. prepare my next meeting ----------

    def _brief_one(self, ws: str, customer: dict, refresh: bool = False) -> tuple[dict, dict | None, bool]:
        calls = self._my_calls(ws, customer)
        emails = cust.emails_for(self.store, ws, customer)
        meeting = self._meeting_for(ws, customer)
        report = self.store.get_record(ws, "research", customer["key"])
        open_p = [t for t in cust.commitments(self.store, ws, customer) if t["status"] != "done"]
        sig = [[c["id"] for c in calls], (report or {}).get("created_at"), [t["id"] for t in open_p],
               (meeting or {}).get("id"), cust.today().isoformat()]
        saved = self.store.get_record(ws, "brief", customer["key"])
        if saved and saved.get("sig") == sig and not refresh:
            return saved, meeting, True
        brief = insights.meeting_brief(self.llm, customer, meeting, calls, emails, report, open_p,
                                       cust.product(self.store, ws))
        return self.store.put_record(ws, "brief", customer["key"], {**brief, "sig": sig}), meeting, False

    def _brief_reply(self, ws: str, customer: dict, brief: dict, meeting: dict | None, saved: bool,
                     full: bool = False) -> dict:
        first = customer["name"].split()[0]
        if not full:
            return reply(views.brief_short(brief, customer, meeting, cust.commitments(self.store, ws, customer),
                                           cust.today(), demo.is_demo(ws)),
                         ("Rehearse it", f"Train me for {first}"), ("Full brief", f"full brief {first}"),
                         ("Draft follow-up", f"Create follow-up drafts for {first}"), card="Ready?")
        return reply(views.brief_view(brief, customer, meeting, cust.commitments(self.store, ws, customer),
                                      self.store.get_record(ws, "research", customer["key"]),
                                      len(self._my_calls(ws, customer)),
                                      len(cust.emails_for(self.store, ws, customer)), cust.today(),
                                      demo.is_demo(ws), saved),
                     (f"Train me for {first}", f"Train me for {first}"),
                     ("Follow-up drafts", "Create follow-up drafts"), (f"Research {first}", f"Research {first}"),
                     card="What next?")

    def act_prepare(self, ws: str, st: dict, text: str) -> list[dict]:
        refresh = bool(re.search(r"\b(refresh|again|redo)\b", text, re.I))
        if re.search(r"\b(all|every|each)\b.*\bmeetings?\b|\bmy meetings\b", text, re.I):
            soon = [m for m in self._upcoming_meetings(ws, 7) if (cust.day_of(m["at"]) - cust.today()).days <= 7]
            people = [c for c in (cust.get(self.store, ws, m["customer"]) for m in soon) if c]
            if not people:
                where = ("in your calendar with a customer I know" if self._cal(ws).connected() else
                         "in this workspace, and Google Calendar is not connected")
                return [reply(f"I found no meeting in the next seven days {where}.\n\n`Prepare all my customers for "
                              "next week` gives a preparation list for every customer instead.",
                              ("Prepare my customers", "Prepare all my customers for next week"))]
            with ThreadPoolExecutor(max_workers=3) as pool:
                rows = list(pool.map(lambda c: (c, *self._brief_one(ws, c, refresh)), people[:3]))
            return [self._brief_reply(ws, c, b, m, saved) for c, b, m, saved in rows]
        customer, ask = self._customer(ws, st, text, "Prepare me for")
        if not customer:
            return ask
        if not self._my_calls(ws, customer) and not cust.emails_for(self.store, ws, customer):
            return [reply(f"There is no saved conversation or email with {customer['name']}, so a brief would be "
                          f"guesswork. Save a conversation with them first.")]
        brief, meeting, saved = self._brief_one(ws, customer, refresh)
        self._remember(ws, st, customer)
        return [self._brief_reply(ws, customer, brief, meeting, saved, full=bool(re.search(r"\bfull\b", text, re.I)))]

    def act_next_week(self, ws: str, st: dict) -> list[dict]:
        now = cust.today()
        people = cust.directory(self.store, ws)
        if not people:
            return self._empty(ws, "a customer list")
        rows = []
        for c in people:
            calls = self._my_calls(ws, c)
            spots = insights.weak_spots(calls)
            rows.append({"customer": c, "meeting": next(iter(cust.meetings(self.store, ws, c)), None),
                         "last": calls[-1] if calls else None, "spot": spots[0] if spots else None,
                         "open": sorted([t for t in cust.commitments(self.store, ws, c) if t["status"] != "done"],
                                        key=lambda t: t.get("due") or "9999"),
                         "research": self.store.get_record(ws, "research", c["key"])})
        rows.sort(key=lambda x: (0 if x["meeting"] else 1, x["meeting"]["at"] if x["meeting"] else "",
                                 -sum(1 for t in x["open"] if cust.due_state(t, now)[0] == "overdue")))
        first = rows[0]["customer"]["name"].split()[0]
        return [reply(views.next_week_view(rows, now, demo.is_demo(ws)),
                      ("Research all customers", "Research all my customers for next week"),
                      ("Prepare my meeting", f"Prepare me for {first}'s meeting"),
                      ("Follow-up drafts", "Create follow-up drafts"), card="What next?")]

    # ---------- 4. train me for a customer ----------

    def act_train(self, ws: str, st: dict, text: str, customer_key: str = "", keys=None) -> list[dict]:
        keys = keys or insights.skill_keys(text)
        biggest = bool(re.search(r"\b(biggest|main|worst|top) (weakness|mistake|problem)\b", text, re.I))
        customer = cust.get(self.store, ws, customer_key) if customer_key else None
        if not customer:
            found = cust.find(self.store, ws, text)
            if len(found) > 1:
                return [reply("Which customer do you want to practise with?",
                              *[(c["name"], f"Train me for {c['name']}") for c in found[:4]], card="Choose one")]
            customer = found[0] if found else None
        all_calls = self._my_calls(ws)
        if not all_calls:
            return self._empty(ws, "a practice")
        if not customer and not keys and not biggest:
            nxt = cust.meetings(self.store, ws)
            customer = cust.get(self.store, ws, nxt[0]["customer"]) if nxt else None
        calls = self._my_calls(ws, customer) if customer else all_calls
        if customer and not calls:
            return [reply(f"There is no saved conversation with {customer['name']} to build a practice from. I "
                          f"practise from what really happened, not from guesses.",
                          ("Practice my biggest weakness", "Practice my biggest weakness"))]
        picked = insights.pick_focus(calls, keys) or (insights.pick_focus(all_calls, keys) if keys and not customer
                                                      else None) or insights.pick_focus(calls)
        note = ""
        if keys and picked and (picked[0]["dept"], picked[0]["key"]) not in keys:
            note = "*No weak moment on that exact skill is on record, so this practice uses your weakest related skill.*\n\n"
        if picked:
            spot, call = picked
            inst = max([x for x in spot["low"] if x["call"] == call["id"]], key=lambda x: bool(x.get("quote")))
            r = call["analysis"]["rubric"][spot["key"]]
            focus = {"criterion": spot["key"], "label": spot["label"], "title": inst["title_text"],
                     "why": inst["why"] or r["why"], "quote": inst.get("quote", ""), "line": inst.get("line", 0),
                     "ts": inst.get("ts"), "score": r["score"], "n": 1, "seen_in": len(spot["low"]),
                     "scored_in": spot["scored"]}
        else:  # nothing scored low: rehearse the first coaching priority of the latest conversation
            call = calls[-1]
            if not call["analysis"]["top3"]:
                return [reply(f"No weak spot is on record for {call['customer']}, so there is nothing specific to "
                              f"practise. `Show my Communication DNA` shows where you stand.")]
            top = call["analysis"]["top3"][0]
            r = call["analysis"]["rubric"][top["criterion"]]
            ev = top["ev"] if top["ev"] and top["ev"]["role"] == "employee" else None
            focus = {"criterion": top["criterion"], "label": criterion(call["department"], top["criterion"]).label,
                     "title": top["title"], "why": top["why"] or r["why"], "quote": ev["quote"] if ev else "",
                     "line": ev["line"] if ev else 0, "ts": (ev or {}).get("ts"), "score": r["score"], "n": 1,
                     "seen_in": 1, "scored_in": 1}
        customer = customer or cust.get(self.store, ws, cust.key_of(call["customer"]))
        if customer and customer.get("derived") and customer["key"] in cust.GENERIC:
            customer = None
        meeting = next(iter(cust.meetings(self.store, ws, customer)), None) if customer else None
        earlier = [p for p in self.store.list_practices(ws)
                   if p["focus"]["criterion"] == focus["criterion"]
                   and p.get("customer_key", "") == (customer or {}).get("key", "") and p["call_id"] == call["id"]]
        scored = [p["evaluation"]["focus_score"] for p in earlier
                  if p["status"] == "evaluated" and p["evaluation"]["focus_score"] is not None]
        difficulty = difficulty_for(focus["score"], scored[-1] if scored else None)
        st["retry"] = text
        self.store.set_state(ws, st)
        t0 = time.monotonic()
        if customer and customer.get("persona"):
            scenario = persona_scenario(customer, call, focus, meeting)
            groups, _ = topic_for(call["department"], focus["criterion"])
            lines = [t for g, t in customer["persona"]["objections"] if g in groups]
            if earlier and lines:  # a new opening on each attempt, still inside the skill's topic
                scenario["opening_line"] = lines[len(earlier) % len(lines)]
        else:
            history = research.history_block(customer, calls, cust.emails_for(self.store, ws, customer)) \
                if customer else ""
            scenario = build_scenario(self.llm, call, focus, difficulty, [p["scenario"]["title"] for p in earlier],
                                      customer=customer, history=history)
        p = self.store.add_practice(ws, {
            "call_id": call["id"], "employee": call["employee"], "employee_key": call["employee_key"],
            "department": call["department"], "focus": focus, "scenario": scenario, "status": "active",
            "turns": [{"role": "customer", "text": scenario["opening_line"]}], "hints": [],
            "attempt": len(earlier) + 1, "difficulty": difficulty, "setup_elapsed": round(time.monotonic() - t0, 1),
            "customer_key": (customer or {}).get("key", ""), "meeting": (meeting or {}).get("id"),
            "demo": demo.is_demo(ws)})
        st.pop("retry", None)
        st["practice"] = p["id"]
        self._remember(ws, st, customer)
        self.store.set_state(ws, st)
        return [reply(note + views.train_short(p, demo.is_demo(ws))),
                reply(f"**{scenario['customer_name']}:** {scenario['opening_line']}", *PRACTICE_BUTTONS,
                      card=YOUR_TURN)]

    # ---------- hear my mistakes, DNA ----------

    def act_hear(self, ws: str, st: dict, text: str) -> list[dict]:
        found = cust.find(self.store, ws, text)
        customer = found[0] if len(found) == 1 else None
        calls = self._my_calls(ws, customer)
        if not calls:
            return self._empty(ws, "a replay")
        keys = insights.skill_keys(text)
        moments = insights.mistake_moments(calls, keys) or (insights.mistake_moments(calls) if keys else [])
        self._remember(ws, st, customer)
        first = (customer["name"] if customer else moments[0]["customer"] if moments else calls[-1]["customer"]).split()[0]
        if not re.search(r"\bfull\b|\ball\b", text, re.I) and len(moments) > 2:
            moments = moments[:2]
        return [reply(views.moments_view(moments, demo.is_demo(ws), customer),
                      (f"Train me for {first}", f"Train me for {first}"),
                      ("Communication DNA", "Show my Communication DNA"),
                      ("Follow-up drafts", "Create follow-up drafts"), card="What next?")]

    def act_dna(self, ws: str, st: dict, text: str) -> list[dict]:
        me = self._me(ws)
        calls = self._my_calls(ws)
        if not calls:
            return self._empty(ws, "a profile")
        practices = self.store.list_practices(ws, employee=me["key"])
        mine = [t for t in cust.commitments(self.store, ws) if t.get("employee_key") == me["key"]]
        d = insights.communication_dna(calls, practices, mine, cust.today())
        mode = intents.dna_mode(text)
        if not re.search(r"\bfull\b|\bin detail\b", text, re.I):
            r = reply(views.dna_short(d, demo.is_demo(ws), mode), ("Practise it", "Practice my biggest weakness"),
                      ("Full profile", "Show my Communication DNA in full"), ("Plan", "Build my improvement plan")
                      if mode != "plan" else ("My progress", "Show my progress"), card="What next?")
            if mode in ("dna", "weak"):
                r["files"] = self.report_files(report.performance_report(me["name"], d, calls, demo.is_demo(ws)),
                                               "lango-performance-report")
            else:
                r["text"] = r["text"].replace("\n📄 Full report attached.", "")
            return [r]
        return [reply(views.dna_view(d, me["name"], demo.is_demo(ws), mode),
                      ("Improvement plan", "Build my improvement plan"),
                      ("Practise my weakness", "Practice my biggest weakness"), ("Show my progress", "Show my progress"),
                      ("Hear my mistakes", "Hear my mistakes"), card="What next?")]

    # ---------- follow-ups, missed commitments, drafts ----------

    def _followup_groups(self, ws: str) -> tuple[list[dict], list[dict]]:
        now = cust.today()
        tasks = [t for t in self.store.list_tasks(ws) if t["status"] != "done"]
        groups = []
        for c in cust.directory(self.store, ws):
            mine = sorted([t for t in tasks if t.get("kind") == "commitment" and t.get("customer") == c["key"]],
                          key=lambda t: (t.get("due") is None, t.get("due") or ""))
            if mine:
                groups.append({"customer": c, "open": mine, "meeting": next(iter(cust.meetings(self.store, ws, c)), None),
                               "theirs": cust.customer_promises(self.store, ws, c),
                               "late": sum(1 for t in mine if cust.due_state(t, now)[0] == "overdue")})
        groups.sort(key=lambda g: (-g["late"], g["meeting"]["at"] if g["meeting"] else "9999"))
        return groups, [t for t in tasks if t.get("kind") != "commitment"]

    def act_followups(self, ws: str, st: dict, text: str = "") -> list[dict]:
        if re.search(r"\bfull\b|\bin detail\b", text, re.I):
            groups, other = self._followup_groups(ws)
            return [reply(views.followups_view(groups, other, cust.today(), demo.is_demo(ws)),
                          ("Write drafts", "Create follow-up drafts"))]
        groups, other = self._followup_groups(ws)
        ids = [t["id"] for g in groups for t in g["open"]][:2]
        return [reply(views.followups_short(groups, other, cust.today(), demo.is_demo(ws)),
                      ("Write drafts", "Create follow-up drafts"), ("Full list", "Manage my follow-ups in full"),
                      *[(f"Mark {i} done", f"done {i}") for i in ids], card="What next?")]

    def act_missed(self, ws: str, st: dict, full: bool = False) -> list[dict]:
        now = cust.today()
        open_p = [t for t in cust.commitments(self.store, ws) if t["status"] != "done"]
        late = sorted([t for t in open_p if cust.due_state(t, now)[0] == "overdue"], key=lambda t: t["due"])
        undated = [t for t in open_p if cust.due_state(t, now)[0] == "undated"]
        unanswered = [{**u, "customer": c["customer"], "ev": {**u["ev"], "call": c["id"], "at": c["created_at"]}}
                      for c in self._my_calls(ws) for u in c["analysis"].get("unanswered", [])]
        people = {c["key"]: c for c in cust.directory(self.store, ws)}
        view = views.missed_view if full else views.missed_short
        return [reply(view(late, undated, unanswered, people, now, demo.is_demo(ws)),
                      ("Write drafts", "Create follow-up drafts"),
                      *([] if full else [("Full list", "Find my missed commitments in full")]), card="What next?")]

    def act_drafts(self, ws: str, st: dict, text: str) -> list[dict]:
        is_demo = demo.is_demo(ws)
        if re.match(r"^\W*(show|my|drafts?)\b", text, re.I) and not re.search(r"\b(create|write|new)\b", text, re.I):
            saved = self.store.list_records(ws, "draft")
            if saved:
                return [reply(views.drafts_view(saved, is_demo, fresh=False),
                              ("Create new drafts", "Create follow-up drafts"))]
        me = self._me(ws)
        if not me:
            return self._empty(ws, "a follow-up draft")
        named = cust.find(self.store, ws, text)
        people = named or cust.directory(self.store, ws)
        items, skipped = [], []
        for c in people:
            open_p = [t for t in cust.commitments(self.store, ws, c) if t["status"] != "done"]
            calls = self._my_calls(ws, c)
            if (open_p or named) and calls:
                items.append({"customer": c, "calls": calls, "emails": cust.emails_for(self.store, ws, c),
                              "commitments": open_p, "employee": me["name"]})
            elif calls:
                skipped.append(c["name"])
        if not items:
            return [reply("There is no open promise to a customer on record, so there is nothing to follow up. "
                          "A promise is saved when a conversation is analysed and you said you would do something.")]
        items = items[:4]
        drafts = insights.followup_drafts(self.llm, items, cust.product(self.store, ws), cust.meetings(self.store, ws))
        if not drafts:
            raise LLMError("The model did not return a usable draft. Please try again.")
        out = []
        for d in drafts:
            for old in self.store.list_records(ws, "draft"):  # one current draft per customer
                if old["customer"] == d["customer"] and old["status"] == "draft":
                    self.store.delete_records(ws, "draft", old["id"])
            rec_id = f"D-{uuid.uuid4().hex[:4].upper()}"
            out.append(self.store.put_record(ws, "draft", rec_id, {**d, "status": "draft", "created_at": now_iso()}))
        return [reply(views.drafts_view(out, is_demo, skipped=skipped),
                      ("Send it", f"send {out[0]['id']}"), (f"Approve {out[0]['id']}", f"approve {out[0]['id']}"),
                      ("Manage my follow-ups", "Manage my follow-ups"), card="What next?")]

    def act_approve(self, ws: str, draft_id: str) -> list[dict]:
        d = self.store.get_record(ws, "draft", draft_id.upper())
        if not d:
            return [reply(f"There is no draft {draft_id.upper()} in this workspace. `drafts` lists them.")]
        self.store.put_record(ws, "draft", d["id"], {**d, "status": "approved", "approved_at": now_iso()})
        from . import mail
        if mail.provider_for(self.store, ws).connected():
            return [reply(f"Draft **{d['id']}** to {d['name']} is approved. ✉️ **It has not been sent yet.**",
                          ("Send it", f"send {d['id']}"), ("Show drafts", "drafts"))]
        return [reply(f"Draft **{d['id']}** to {d['name']} is marked as approved by you.\n\n✉️ **It has not been "
                      f"sent.** Email is not connected, so nothing has left Lango. Copy the text "
                      f"into your own email, send it, then mark the promises it covers as done"
                      + (f" (`done {d['covers'][0]}`)" if d.get("covers") else "") + ".",
                      ("Connect email", "connect email"), ("Show drafts", "drafts"))]

    # ---------- week, customers, product, integrations ----------

    def act_week(self, ws: str, st: dict, text: str = "") -> list[dict]:
        calls = self._my_calls(ws)
        if not calls:
            return self._empty(ws, "a weekly review")
        me = self._me(ws)
        now = cust.today()
        w = insights.week_summary(calls, self._trends(calls), self.store.list_tasks(ws),
                                  cust.meetings(self.store, ws), cust.directory(self.store, ws), now)
        if not re.search(r"\bfull\b|\bin detail\b", text, re.I):
            return [reply(views.week_short(w, demo.is_demo(ws)), ("My day", "my day"),
                          ("Full week", "Analyze my week in full"), ("My report", "send my performance report"),
                          card="What next?")]
        return [reply(views.week_view(w, now, demo.is_demo(ws), me["name"]),
                      ("Prepare my customers", "Prepare all my customers for next week"),
                      ("Follow-up drafts", "Create follow-up drafts"),
                      ("Communication DNA", "Show my Communication DNA"), card="What next?")]

    def act_customers(self, ws: str, st: dict) -> list[dict]:
        people = cust.directory(self.store, ws)
        counts = {c["key"]: {"calls": len(self._my_calls(ws, c)),
                             "emails": len(cust.emails_for(self.store, ws, c)),
                             "open": sum(1 for t in cust.commitments(self.store, ws, c) if t["status"] != "done")}
                  for c in people}
        return [reply(views.customers_view(people, counts, cust.meetings(self.store, ws), cust.today(),
                                           demo.is_demo(ws)),
                      *[(f"Research {c['name'].split()[0]}", f"Research {c['name']}") for c in people[:3]])]

    def act_product(self, ws: str, text: str = "") -> list[dict]:
        m = re.match(r"^\s*product\s*:\s*(.+)$", text or "", re.I | re.S)
        if m:
            if demo.is_demo(ws):
                return [reply("The demo product profile is fixed, so the demo stays consistent. Switch to "
                              "`my workspace` to save your own product information.", ("My workspace", "my workspace"))]
            body = " ".join(m.group(1).split())[:3000]
            if len(body) < 20:
                return [reply("Please describe the product in a sentence or two: what it does, its main features, "
                              "what it does not do, and the price if you want me to use it.")]
            name = re.split(r"\s+(?:is|are)\s+|[.:,]", body, maxsplit=1)[0][:60]
            self.store.put_record(ws, "product", "profile", {"name": name, "text": body})
            return [reply("Saved your product information. I will only use what you wrote.\n\n"
                          + views.product_view(cust.product(self.store, ws), False))]
        return [reply(views.product_view(cust.product(self.store, ws), demo.is_demo(ws)))]

    def act_report(self, ws: str, st: dict) -> list[dict]:
        """The performance report as a PDF in Lango's colours, built from the saved scores and quotes."""
        me = self._me(ws)
        calls = self._my_calls(ws)
        if not calls:
            return self._empty(ws, "a performance report")
        practices = self.store.list_practices(ws, employee=me["key"])
        mine = [t for t in cust.commitments(self.store, ws) if t.get("employee_key") == me["key"]]
        d = insights.communication_dna(calls, practices, mine, cust.today())
        pdf = report.performance_report(me["name"], d, calls, demo.is_demo(ws))
        weak = d["weakest"][0]["label"] if d["weakest"] else ""
        avgs = [c["analysis"]["avg"] for c in calls if c["analysis"].get("avg") is not None]
        text = (f"📄 **Your performance report** · {len(calls)} calls · average "
                f"{round(sum(avgs) / len(avgs), 1) if avgs else 'n/a'}/5"
                + (f"\n🎯 Work on first: **{weak}**." if weak else "") + "\nThe full report is attached.")
        return [{**reply(text, ("Practise it", "Practice my biggest weakness"), ("Hear mistakes", "Hear my mistakes"),
                         card="What next?"),
                 "files": self.report_files(pdf, "lango-performance-report")}]

    def act_integrations(self, ws: str = "") -> list[dict]:
        rows = integrations.status(self.llm, self.store, ws)
        connect = [("Connect calendar", "connect calendar")] if ws and not demo.is_demo(ws) and \
            not any(r["name"] == "Google Calendar" and r["icon"] == "✅" for r in rows) else []
        return [reply(views.integrations_view(rows), *connect, ("Open the demo", "demo"))]

    # ---------- when no pattern matched ----------

    def _ask_router(self, ws: str, text: str) -> tuple[str, str]:
        """Asks the model which action a free-form sentence means. Returns (intent, customer name) or ('none', '')."""
        if not getattr(self.llm, "configured", True) or len(text) > 240:
            return "none", ""
        people = ", ".join(c["name"] for c in cust.directory(self.store, ws)) or "none"
        try:
            raw = ask_json(self.llm, prompts.ROUTE_SYSTEM.format(customers=people), text, max_tokens=600,
                           temperature=0.0)
        except LLMError:
            return "none", ""
        intent = str(raw.get("intent") or "none").strip().lower()
        intent = {"commitments": "missed"}.get(intent, intent)
        return (intent if intent in intents.ROUTABLE else "none"), str(raw.get("customer") or "")[:60]
