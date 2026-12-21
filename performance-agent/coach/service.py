"""The conversation: what a message means, which step comes next, and what is saved.

One entry point, `handle(user, text)`, used by both the ASI:One agent and the browser interface. Routing is plain
code first, so the same message always does the same thing; the model is asked what a message means only when no
pattern matches.

Every sender has two separate workspaces: a private demo copy with simulated data (the default for a new sender) and
their own workspace. Sending a transcript always goes to their own workspace, so demo records and real records never
mix."""
from __future__ import annotations

import re
import time
from datetime import datetime, timezone

from . import demo_content
from . import customers as cust
from . import demo, engine, intents, prompts, render, report, transcribe, views
from .actions import MAX_BUTTONS, PRACTICE_BUTTONS, YOUR_TURN, JudgeActions, reply
from .analysis import (analyze, build_scenario, customer_reply, difficulty_for, evaluate_practice, practice_hint)
from .llm import LLM, LLMError, ask_json
from .rubrics import criterion, dept_label, parse_department
from .store import Store, employee_key, now_iso
from .transcript import (CUSTOMER_LABELS, EMPLOYEE_LABELS, assign_roles, injection_lines, measures, parse_submission,
                         split_turns, transcript_hash)
from .trends import employee_trend, team_overview
from .workflows import Workflows

MAX_INPUT = 30000
MAX_PRACTICE_REPLIES = 12
MAX_HINTS = 3
PRACTICE_IDLE_SECONDS = 20 * 60  # a practice left this long is closed by the next message
START_RE = re.compile(r"^(?:please\s+)?(?:(?:analy[sz]e|new call)\b.{0,40}|"
                      r"(?:sales|customer[\s-]*service|customer[\s-]*support|service|support)"
                      r"(?:\s+(?:call|transcript))?)\s*[:.]?$", re.I)
CALL_RE = re.compile(r"^(?:show |open |view )?(?:call |record )?(c-[0-9a-f]{4})$")
PRACTICE_RE = re.compile(r"^practi[cs]e(\s+again)?(?:\s+(?:call\s+)?(c-[0-9a-f]{4}))?"
                         r"(?:\s+(?:priority\s+)?#?([123]))?$")
MENU_WORDS = {"history", "calls", "manager", "team", "dashboard", "tasks", "employees", "records", "menu", "demo"}
# Actions that name a customer: asking for a demo customer from your own workspace switches to the demo.
CUSTOMER_ACTIONS = {"research", "prepare", "train", "hear", "analyze_calls", "drafts", "followups", "missed", "dna",
                    "timeline", "promises"}
GREETINGS = {"hi", "hello", "hey", "start", "hi there", "hello there", "good morning", "good afternoon", "begin"}
MENU_ASKS = {"menu", "?", "what can you do", "commands", "what do you do", "options", "main menu", "show menu",
             "what can you do for me", "who are you", "what is this", "what is lango"}
END_WORDS = {"end", "end practice", "finish", "done", "stop", "end call", "feedback", "end the practice",
             "end practice and get feedback", "end and get feedback"}
ROOT = "::root"
OWN_NOTE = ("📁 *This is saved in your own workspace, not in the demo. `demo` takes you back to the demo "
            "workspace.*\n\n")
READ_ONLY = {"dna", "week", "followups", "missed", "hear", "customers", "product", "integrations", "next_week",
             "brief", "meetings", "availability", "timeline", "promises", "inbox", "report"}


def _is_name(label: str) -> bool:
    """True when a speaker label looks like a person's name rather than 'Agent', 'A' or 'Speaker 1'."""
    low = label.lower()
    return (len(label) >= 3 and low not in EMPLOYEE_LABELS and low not in CUSTOMER_LABELS
            and not re.search(r"\d", label) and not low.startswith(("speaker", "person", "caller")))


class CoachService(Workflows, JudgeActions):
    def __init__(self, store: Store, llm: LLM):
        self.store, self.llm = store, llm

    # ---------- workspaces ----------

    def _mode(self, user: str) -> dict:
        return self.store.get_state(user + ROOT)

    def _ws(self, user: str, root: dict | None = None) -> str:
        """The workspace the sender is in: their private demo copy (default for a new sender) or their own records."""
        root = self._mode(user) if root is None else root
        if root.get("mode", "demo") == "demo":
            ws = demo.workspace(user)
            demo.ensure(self.store, ws)
            return ws
        return user

    def _set_mode(self, user: str, root: dict, mode: str) -> None:
        root["mode"] = mode
        self.store.set_state(user + ROOT, root)

    def welcome(self, user: str) -> list[dict]:
        """What a sender sees when they open the agent: the welcome on first contact, the menu after that."""
        root = self._mode(user)
        ws = self._ws(user, root)
        if root.get("welcomed"):
            return [self.menu_reply(ws)]
        root["welcomed"] = True
        self.store.set_state(user + ROOT, root)
        return self.act_brief(ws, self.store.get_state(ws), first_time=True)

    @staticmethod
    def _is_intake(text: str) -> bool:
        """True when the message starts or contains a call to analyse (which always belongs to the own workspace)."""
        if len(split_turns(parse_submission(text)["body"])) >= 2:
            return True
        first = text.split("\n", 1)[0].strip()
        return len(first) < 60 and bool(START_RE.match(first)) and not intents.detect(first)

    # ---------- entry point ----------

    def handle(self, user: str, text: str, selection: dict | None = None) -> list[dict]:
        """Answers one message. Outside a practice, the answer always ends with a way back to the menu."""
        return self._way_home(user, self._handle(user, text, selection))

    def _way_home(self, user: str, out: list[dict]) -> list[dict]:
        st = self.store.get_state(self._ws(user))
        if not out or st.get("practice") or st.get("await"):  # mid-practice, or waiting for an answer to a question
            return out
        last = out[-1]
        if last.get("home") or any(b["send"].lower() in ("menu", "help") for r in out for b in r["buttons"]):
            return out
        if len(last["buttons"]) >= MAX_BUTTONS:  # a card shows four buttons in full
            return out
        return out[:-1] + [{**last, "card": last.get("card") or "What next?",
                            "buttons": [*last["buttons"], {"label": "Menu", "send": "menu"}]}]

    def _handle(self, user: str, text: str, selection: dict | None = None) -> list[dict]:
        text = intents.strip_mentions(text or "").strip()
        if selection:
            text = self._selection_text(selection) or text
        if not text:
            return []
        if len(text) > MAX_INPUT:
            return [reply(f"That message is too long ({len(text):,} characters). Please send at most {MAX_INPUT:,}.")]
        root = self._mode(user)
        first_contact = not root.get("welcomed")
        if first_contact:
            root["welcomed"] = True
            self.store.set_state(user + ROOT, root)
        ws = self._ws(user, root)
        st = self.store.get_state(ws)
        low = " ".join(text.lower().split()).strip(" .!?`*")
        try:
            hit = intents.detect(text)
            name = hit[0] if hit else ""
            if st.get("practice") and name != "reset_demo":
                left = self._leave_practice(ws, st, text, hit)
                if left is None:
                    return self._in_practice(ws, st, text)
                out = self._handle(user, text, selection)  # the practice is closed: handle the request normally
                if out and left:
                    out[0] = {**out[0], "text": f"_{left}_\n\n" + out[0]["text"]}
                return out
            if name == "analyze_sample":  # the built-in sample call, analysed exactly like a pasted one
                text, hit, name = demo_content.SAMPLE_CALL, None, ""
            lead = self.act_brief(ws, st, first_time=True) if first_contact else []
            if first_contact and (low in GREETINGS or low in MENU_ASKS or name in ("demo", "brief")):
                self._set_mode(user, root, "demo")
                return lead
            if name in ("demo", "guide", "reset_demo"):
                self._set_mode(user, root, "demo")
                ws = demo.workspace(user)
                if name == "reset_demo":
                    demo.reset(self.store, ws)
                    return lead + [reply("♻️ **Your demo has been reset.** Every practice, research report, draft and "
                                         "completed task in your demo copy was deleted and the simulated records "
                                         "were restored. Your own workspace was not touched.")] \
                        + self.act_demo(ws, {})
                demo.ensure(self.store, ws)
                st = self.store.get_state(ws)
                return lead + (self.act_guide(ws, st) if name == "guide" else self.act_demo(ws, st))
            if name == "own":
                self._set_mode(user, root, "own")
                n = len(self.store.list_calls(user))
                return lead + [reply(f"You are now in **your own workspace** ({render.plural(n, 'saved call')}). The "
                                     f"demo is untouched and separate.\n\n" + views.OWN_NOTE.split("\n", 1)[1]
                                     + "\n\nEvery action in the menu works here on your own records.",
                                     ("Help", "help"), ("Back to the demo", "demo"))]
            note = ""
            if demo.is_demo(ws) and self._is_intake(text):
                self._set_mode(user, root, "own")
                ws, note = user, OWN_NOTE
                st = self.store.get_state(ws)
                lead = []
            elif not demo.is_demo(ws) and name in CUSTOMER_ACTIONS and not st.get("await"):
                # Jordan, Sarah and Alex live in the demo. Asking for one of them from your own workspace takes you
                # back to the demo instead of answering that the customer is unknown.
                dws = demo.workspace(user)
                demo.ensure(self.store, dws)
                found = cust.find(self.store, dws, text)
                if found and not cust.find(self.store, ws, text):
                    self._set_mode(user, root, "demo")
                    ws, st = dws, self.store.get_state(dws)
                    who = found[0]["name"].split()[0]
                    note = (f"🧪 *{who} is a demo customer, so I switched you back to the demo workspace. "
                            f"`my workspace` takes you to your own calls.*\n\n")
            out = self._route(ws, st, text)
            if lead and out and out[0].get("unknown"):
                return lead  # a first message that means nothing yet: the welcome is the answer
            if note and out:
                out[0] = {**out[0], "text": note + out[0]["text"]}
            return lead + out
        except LLMError as e:
            return [reply(f"⚠️ {e}\n\nNothing was saved from that step. Reply `retry` to try again.",
                          ("Retry", "retry"))]

    def working_notice(self, user: str, text: str) -> str | None:
        """A short 'working on it' line for slow steps, so a chat client is not left silent."""
        text = intents.strip_mentions(text or "").strip()
        ws = self._ws(user)
        st = self.store.get_state(ws)
        low = " ".join(text.lower().split()).strip(" .!?`*")
        if st.get("practice"):
            return ("Evaluating what you said against the original conversation. This takes under a minute."
                    if low in END_WORDS else None)
        if len(split_turns(parse_submission(text)["body"])) >= 2:
            return "Reading the call. Analysis usually takes under a minute."
        hit = intents.detect(text)
        if not hit:
            return None
        name = hit[0]
        if name == "analyze_sample":
            return "Reading the sample call. Analysis usually takes under a minute."
        if name == "research":
            found = cust.find(self.store, ws, text)
            if len(found) == 1 and self.store.get_record(ws, "research", found[0]["key"]) \
                    and not low.startswith(("refresh", "redo", "rerun", "update")):
                return None
        if name == "analyze_calls" and not (len(self.store.list_calls(ws)) >= 2
                                            and not self.store.list_records(ws, "patterns")):
            return None
        if name == "analyze_calls":
            return "Looking for what repeats across your conversations. This takes under a minute."
        return intents.SLOW.get(name)

    VIEW_RE = re.compile(r"^(history|manager|employees|tasks|rubric( sales| service)?|call c-[0-9a-f]{4}|"
                         r"practice p-[0-9a-f]{4}|menu|help|drafts|"
                         r"employee .{1,60}|(done|reopen) t-[0-9a-f]{4})$")

    def view(self, user: str, command: str) -> list[dict]:
        """Read-only pages for the browser tabs (history, profile, follow-ups and so on). Works during a practice
        too, and never calls the model."""
        first = " ".join((command or "").split())
        low = first.lower()
        ws = self._ws(user)
        st = dict(self.store.get_state(ws))
        hit = intents.detect(first)
        if hit and hit[0] in READ_ONLY:
            return self._act(ws, st, hit[0], first, guide=False) or []
        if not self.VIEW_RE.match(low):
            return [reply("That page is not available.")]
        if low == "drafts":
            return [reply(views.drafts_view(self.store.list_records(ws, "draft"), demo.is_demo(ws), fresh=False))]
        return self._command(ws, st, first, low) or []

    def status(self, user: str) -> dict:
        ws = self._ws(user)
        st = self.store.get_state(ws)
        practice = self.store.get_practice(ws, st["practice"]) if st.get("practice") else None
        if practice and practice["status"] != "active":
            practice = None
        return {"practice": {"id": practice["id"], "customer": practice["scenario"]["customer_name"],
                             "focus": practice["focus"]["label"]} if practice else None,
                "demo": demo.is_demo(ws), "calls": len(self.store.list_calls(ws)),
                "model_ready": bool(getattr(self.llm, "configured", True))}

    @staticmethod
    def _selection_text(sel: dict) -> str:
        if sel.get("send"):
            return str(sel["send"])
        if sel.get("action") == "analyze":
            dept = "service" if parse_department(str(sel.get("department", ""))) == "service" else "sales"
            return (f"analyze {dept}\nEmployee: {sel.get('employee', '')}\nCustomer: {sel.get('customer', '')}\n"
                    f"Transcript:\n{sel.get('transcript', '')}")
        return ""

    def _save(self, user: str, st: dict) -> None:
        self.store.set_state(user, st)

    # ---------- routing ----------

    def _route(self, user: str, st: dict, text: str) -> list[dict]:
        first = text.split("\n", 1)[0].strip()
        low = first.lower().strip(" .!?`*")
        single = "\n" not in text
        has_turns = len(split_turns(parse_submission(text)["body"])) >= 2

        if single:
            if st.get("confirm_wipe"):
                st.pop("confirm_wipe")
                if low in ("yes delete everything", "yes, delete everything"):
                    self.store.delete_everything(user)
                    return [reply("Everything in this workspace has been deleted: calls, practices, tasks and "
                                  "messages.")]
                self._save(user, st)
                return [reply("Nothing was deleted.")]
            out = self.confirm_proposal(user, st, first)
            if out is not None:
                return out
            parts = engine.split_compound(first, intents.detect)
            if parts:
                return self._run_steps(user, st, parts)
            if not PRACTICE_RE.match(low):
                hit = intents.detect(first)
                if hit:
                    out = self._act(user, st, hit[0], first, hit[1])
                    if out is not None:
                        return out
            out = self._command(user, st, first, low)
            if out is not None:
                return out
        if has_turns:
            return self._intake(user, st, text, fresh=st.get("await") != "transcript")
        if st.get("await"):
            return self._answer(user, st, text)
        if len(first) < 60 and START_RE.match(first):
            return self._intake(user, st, text, fresh=True)
        # A question that names a known employee opens their record.
        found = self._find_employees(user, text, loose=True)
        if found:
            return self._employee_views(user, found[:2])
        if single:  # no pattern matched: the model may propose registered actions, which are checked and run here
            steps = engine.plan(self.llm, self.store, user, text)
            if steps:
                return self._run_steps(user, st, [engine.as_command(s) for s in steps], planned=True)
        menu = self.menu_reply(user)
        return [{**reply("I did not understand that. Here is what I can do.\n\n" + menu["text"],
                         *[(b["label"], b["send"]) for b in menu["buttons"]], card=menu["card"]), "unknown": True}]

    def _act(self, ws: str, st: dict, name: str, text: str, m=None, guide: bool = True) -> list[dict] | None:
        """Runs one of the judge-facing actions. Returns None when `name` is not one of them."""
        slow = name in ("research", "prepare", "drafts", "train", "analyze_calls")
        if slow and guide:
            st["retry"] = text  # so `retry` repeats the action if the model fails
            self._save(ws, st)
        if name == "analyze_calls":
            out = self.act_calls(ws, st, text)
        elif name == "research":
            out = self.act_research(ws, st, text)
        elif name == "prepare":
            out = self.act_prepare(ws, st, text)
        elif name == "next_week":
            out = self.act_next_week(ws, st)
        elif name == "train":
            out = self.act_train(ws, st, text)
        elif name == "hear":
            out = self.act_hear(ws, st, text)
        elif name == "dna":
            out = self.act_dna(ws, st, text)
        elif name == "missed":
            out = self.act_missed(ws, st, full=bool(re.search(r"\bfull\b|\bin detail\b", text, re.I)))
        elif name == "followups":
            out = self.act_followups(ws, st, text)
        elif name == "drafts":
            out = self.act_drafts(ws, st, text)
        elif name == "approve":
            out = self.act_approve(ws, m.group(1))
        elif name == "week":
            out = self.act_week(ws, st, text)
        elif name == "customers":
            out = self.act_customers(ws, st)
        elif name in ("product", "set_product"):
            out = self.act_product(ws, text if name == "set_product" else "")
        elif name == "integrations":
            out = self.act_integrations(ws)
        elif name == "sample":
            out = self.act_sample()
        elif name == "outside":
            out = self.act_outside(ws)
        elif name == "brief":
            out = self.act_brief(ws, st)
        elif name == "inbox":
            out = self.act_inbox(ws, st, text)
        elif name == "send_email":
            out = self.act_send(ws, st, text)
        elif name == "set_email":
            out = self.act_set_email(ws, st, text)
        elif name == "report":
            out = self.act_report(ws, st)
        elif name == "meetings":
            out = self.act_meetings(ws, st, text)
        elif name == "availability":
            out = self.act_availability(ws, st, text)
        elif name == "schedule":
            out = self.act_schedule(ws, st, text)
        elif name == "reschedule":
            out = self.act_reschedule(ws, st, text)
        elif name == "cancel_meeting":
            out = self.act_cancel_meeting(ws, st, text)
        elif name == "timeline":
            out = self.act_timeline(ws, st, text)
        elif name == "promises":
            out = self.act_promises(ws, st, text)
        elif name == "note":
            out = self.act_note(ws, st, text)
        elif name == "task":
            out = self.act_task(ws, st, text)
        elif name == "connect_calendar":
            out = self.act_connect(ws, st)
        elif name == "disconnect_calendar":
            out = self.act_disconnect(ws, st)
        elif name == "timezone":
            out = self.act_timezone(ws, st, text)
        else:
            return None
        if slow and guide:
            now = self.store.get_state(ws)
            if now.pop("retry", None) is not None:
                self._save(ws, now)
        return self.guide_after(ws, name, out) if guide and name != "train" else out

    def _run_steps(self, ws: str, st: dict, commands: list[str], planned: bool = False) -> list[dict]:
        """Runs several actions from one message, in order, within the engine's limits, and says what each did.
        Stops at a step that waits for the person's approval, so nothing later depends on an unconfirmed change."""
        run, out = engine.Run(), []
        for i, command in enumerate(commands[:engine.MAX_STEPS]):
            if run.out_of_time():
                run.record(command, False, 0, "not started: the time limit for one message was reached")
                continue
            st = self.store.get_state(ws)
            last = cust.get(self.store, ws, st.get("last_customer", ""))
            command = engine.carry_customer(command, last["name"] if last and i else "")
            hit = intents.detect(command)
            t0 = time.monotonic()
            try:
                res = self._act(ws, st, hit[0], command, hit[1]) if hit else None
            except Exception as e:  # one failing step must not hide what the others did
                res, err = None, str(e)[:160]
            else:
                err = "" if res else "I could not do this step"
            ms = int((time.monotonic() - t0) * 1000)
            ok = bool(res) and not any(r["text"].startswith("⚠️") for r in res)
            run.record(command, ok, ms, err or (res[0]["text"].split("\n", 1)[0].strip("#* ")[:90] if res else ""))
            out += res or []
            if res and any(r.get("card") == "Needs your approval" for r in res):
                for rest in commands[i + 1:engine.MAX_STEPS]:
                    run.record(rest, False, 0, "waiting: confirm the change above first, then ask again")
                break
        if len(run.steps) > 1 or planned:
            self.store.put_record(ws, "action_run", f"R-{int(time.time() * 1000) % 10**10}", {"steps": run.steps,
                                                                                            "planned": planned})
            last = out[-1] if out else reply("")
            out = out[:-1] + [{**last, "text": last["text"] + "\n\n" + run.summary()}] if out else \
                [reply(run.summary())]
        return out

    def _command(self, user: str, st: dict, first: str, low: str) -> list[dict] | None:
        if low in GREETINGS:
            return self.act_brief(user, st)
        if low in MENU_ASKS:
            return [self.menu_reply(user)]
        if low in ("help", "help me", "how does this work", "how do i use this"):
            return [self.menu_reply(user, full=True)]
        if low in ("cancel", "never mind", "nevermind", "quit"):
            st.pop("pending", None), st.pop("await", None), st.pop("retry", None)
            self._save(user, st)
            return [reply("Cancelled. Nothing was saved.")]
        if low == "retry":
            if st.get("pending") and st["pending"].get("body"):
                return self._advance(user, st)
            if st.get("retry"):
                return self._route(user, st, st["retry"])
            return [reply("There is nothing to retry.")]
        m = CALL_RE.match(low)
        if m:
            return self._call_record(user, m.group(1).upper())
        if low in ("history", "calls", "call history", "records", "show history", "saved calls"):
            return [reply(render.history_view(self.store.list_calls(user), self.store.list_practices(user),
                                              self.store.list_tasks(user)),
                          ("Manager view", "manager"), ("Tasks", "tasks"))]
        if low in ("manager", "team", "dashboard", "manager view", "team performance", "team view", "manager dashboard"):
            calls = self.store.list_calls(user)
            open_tasks = sum(1 for t in self.store.list_tasks(user) if t["status"] != "done")
            return [reply(render.manager_view(team_overview(calls, self.store.list_practices(user)), open_tasks),
                          ("Employees", "employees"), ("Call history", "history"))]
        if low in ("employees", "people", "staff", "employee"):
            groups = self._employee_groups(user)
            return [reply(render.employees_view(groups),
                          *[(f"Open {name}", f"employee {name}") for name, _, _ in groups[:8]])]
        m = re.match(r"^(?:employee|profile|trends?|development|progress|compare)\s+(.+)$", low)
        if m:
            found = self._find_employees(user, m.group(1))
            if not found:
                return [reply(f"No employee matching “{m.group(1)}” has calls in this workspace. `employees` lists "
                              f"everyone on record.")]
            return self._employee_views(user, found[:2])
        if low in ("tasks", "task list", "todo", "to do", "all tasks"):
            return [self._tasks_reply(user)]
        m = re.match(r"^(done|complete|completed|finish|reopen|undo)\s+(t-[0-9a-f]{4})$", low)
        if m:
            status = "open" if m.group(1) in ("reopen", "undo") else "done"
            t = self.store.set_task_status(user, m.group(2), status)
            if not t:
                return [reply(f"There is no task {m.group(2).upper()} in this workspace.")]
            return [self._tasks_reply(user, f"Task {t['id']} is now **{status}**.\n\n")]
        m = re.match(r"^(?:add task|task)\s*[:\-]?\s+(.{3,300})$", first, re.I)
        if m:
            t = self.store.add_task(user, m.group(1).strip(), kind="manual")
            return [self._tasks_reply(user, f"Saved task **{t['id']}**.\n\n")]
        m = re.match(r"^rubrics?(?:\s+(.*))?$", low)
        if m:
            dept = parse_department(m.group(1) or "")
            if dept:
                return [reply(render.rubric_view(dept))]
            return [reply(render.rubric_view("sales")), reply(render.rubric_view("service"))]
        m = re.match(r"^(?:practi[cs]e |session )?(p-[0-9a-f]{4})$", low)
        if m:
            p = self.store.get_practice(user, m.group(1))
            call = self.store.get_call(user, p["call_id"]) if p else None
            if not p or not call:
                return [reply(f"There is no practice {m.group(1).upper()} in this workspace.")]
            return [reply(render.practice_record(p, call), ("Call record", f"call {call['id']}"),
                          (f"{p['employee']}'s development", f"employee {p['employee']}"))]
        m = PRACTICE_RE.match(low)
        if m:
            return self._practice_start(user, st, first, call_id=(m.group(2) or "").upper() or None,
                                        n=int(m.group(3) or 0), again=bool(m.group(1)))
        m = re.match(r"^email(?:\s+(c-[0-9a-f]{4}))?$", low)
        if m:
            call = self._pick_call(user, st, (m.group(1) or "").upper() or None)
            if not call:
                return [reply("There is no saved call to show an email draft for.")]
            return [reply(render.followup_part(call, self.store.list_tasks(user, call_id=call["id"]), [], hints=False))]
        m = re.match(r"^delete (?:call )?(c-[0-9a-f]{4})$", low)
        if m:
            ok = self.store.delete_call(user, m.group(1))
            if st.get("last_call") == m.group(1).upper():
                st.pop("last_call")
                self._save(user, st)
            return [reply(f"Call {m.group(1).upper()} and its practices and tasks were deleted." if ok else
                          f"There is no call {m.group(1).upper()} in this workspace.")]
        if low in ("delete all my data", "delete everything", "delete all", "reset workspace"):
            if demo.is_demo(user):
                return [reply("You are in the demo workspace. `reset my demo` restores it to its starting state. To "
                              "delete your own records, switch with `my workspace` first.",
                              ("Reset my demo", "reset my demo"))]
            st["confirm_wipe"] = True
            self._save(user, st)
            return [reply("This deletes every call, practice, task and message in this workspace and cannot be "
                          "undone. Reply `yes, delete everything` to confirm, or anything else to keep your data.")]
        return None

    def _tasks_reply(self, user: str, lead: str = "") -> dict:
        tasks = self.store.list_tasks(user)
        open_ids = [t["id"] for t in tasks if t["status"] != "done"][:6]
        return reply(lead + render.tasks_view(tasks), *[(f"Mark {tid} done", f"done {tid}") for tid in open_ids])

    # ---------- intake ----------

    def _intake(self, user: str, st: dict, text: str, fresh: bool) -> list[dict]:
        p = parse_submission(text)
        pend = {} if fresh else dict(st.get("pending") or {})
        for k in ("department", "employee", "customer", "recording"):
            if p.get(k):
                pend[k] = p[k]
        if p["body"] and split_turns(p["body"]):
            pend["body"] = p["body"]
            pend.pop("speaker_map", None)
        st["pending"] = pend
        return self._advance(user, st)

    def _answer(self, user: str, st: dict, text: str) -> list[dict]:
        pend, want = st.setdefault("pending", {}), st.get("await")
        one_line = " ".join(text.split())
        if want == "department":
            dept = parse_department(one_line)
            if not dept:
                return [reply("Please reply **sales** or **customer service**, so I use the right rubric.",
                              ("Sales", "sales"), ("Customer Service", "customer service"))]
            pend["department"] = dept
        elif want == "employee":
            if len(one_line) > 60 or len(one_line) < 2:
                return [reply("Please send just the employee's name.")]
            pend["employee"] = one_line
        elif want == "speaker":
            labels = []
            for t in split_turns(pend.get("body", "")):
                if t["label"] not in labels:
                    labels.append(t["label"])
            pick = next((lab for lab in labels if lab.lower() == one_line.lower().strip(" .`*\"'")), None)
            if not pick:
                return [reply("Please reply with one of these speaker labels, exactly as written: "
                              + ", ".join(f"`{lab}`" for lab in labels) + ".",
                              *[(lab, lab) for lab in labels[:4]])]
            pend["speaker_map"] = {pick: "employee"}
            if len(labels) == 2:
                pend["speaker_map"][next(lab for lab in labels if lab != pick)] = "customer"
        elif want == "transcript":
            p = parse_submission(text)
            for k in ("department", "employee", "customer"):
                if p[k]:
                    pend[k] = p[k]
            pend["body"] = p["body"] or text
        return self._advance(user, st)

    def _advance(self, user: str, st: dict) -> list[dict]:
        """Asks for whatever is still missing, one thing at a time, then runs the analysis."""
        pend = st.setdefault("pending", {})

        def ask(want: str, text: str, *buttons) -> list[dict]:
            st["await"] = want
            self._save(user, st)
            return [reply(text, *buttons, card="Choose one" if buttons else None)]

        dept_note = f" for the **{dept_label(pend['department'])}** rubric" if pend.get("department") else ""
        if not pend.get("body"):
            return ask("transcript", f"Paste the call transcript{dept_note}, one speaker per line:\n\n```\n"
                                     "Employee: Alex Chen\nCustomer: Jordan Lee\nTranscript:\nCustomer: ...\n"
                                     "Employee: ...\n```")
        turns = split_turns(pend["body"])
        if len(turns) < 2:
            pend.pop("body")
            return ask("transcript", "I could not find at least two speaker turns in that. Please paste the "
                                     "transcript with a speaker label at the start of each line, for example "
                                     "`Customer: ...` and `Employee: ...`.")
        if not pend.get("department"):
            return ask("department", "Is this a **Sales** call or a **Customer Service** call? Each has its own "
                                     "rubric, so I will not guess.",
                       ("Sales", "sales"), ("Customer Service", "customer service"))
        turns, unknown = assign_roles(turns, pend.get("employee"), pend.get("customer"), pend.get("speaker_map"))
        if unknown:
            labels = []
            for t in turns:
                if t["label"] not in labels:
                    labels.append(t["label"])
            return ask("speaker", "I cannot tell which speaker is the employee, and I will not score the wrong "
                                  "person. The speakers are: " + ", ".join(f"`{lab}`" for lab in labels)
                                  + ". **Which one is the employee?**", *[(lab, lab) for lab in labels[:4]])
        emp = [t for t in turns if t["role"] == "employee"]
        cust = [t for t in turns if t["role"] == "customer"]
        if not emp or not cust:
            missing = "employee" if not emp else "customer"
            pend.pop("body")
            return ask("transcript", f"That transcript has no {missing} lines, so there is nothing to evaluate. "
                                     f"Please paste a transcript that includes both sides.")
        if not pend.get("employee"):
            label = emp[0]["label"]
            if not _is_name(label):
                return ask("employee", "What is the employee's name? I use it to keep their calls together and "
                                       "show their development over time.")
            pend["employee"] = label
        if not pend.get("customer"):
            label = cust[0]["label"]
            pend["customer"] = label if _is_name(label) else "Customer"
        return self._run_analysis(user, st, turns)

    def _run_analysis(self, user: str, st: dict, turns: list[dict]) -> list[dict]:
        pend = st["pending"]
        dept, employee, customer = pend["department"], pend["employee"].strip(), pend["customer"].strip()
        key, digest = employee_key(employee), transcript_hash(turns)
        st.pop("await", None)
        dup = self.store.find_duplicate(user, key, dept, digest)
        if dup:
            st.pop("pending", None)
            st["last_call"] = dup["id"]
            self._save(user, st)
            return [reply(f"This exact transcript is already saved for {dup['employee']} as call **{dup['id']}**, "
                          f"so I did not analyse it again. Here is the saved record.")] + \
                self._call_record(user, dup["id"])
        self._save(user, st)  # keeps the submission, so `retry` works if the model fails
        previous = self.store.list_calls(user, key, dept)
        flags = []
        inj = injection_lines(turns)
        if inj:
            flags.append("Line" + ("s " if len(inj) > 1 else " ") + ", ".join(str(n) for n in inj)
                         + " read like instructions to an AI. They were treated as conversation text only and "
                           "were not followed.")
        n_emp = sum(1 for t in turns if t["role"] == "employee")
        if n_emp < 2:
            flags.append(f"Short transcript: only {n_emp} employee turn. Expect several unscored criteria.")
        if not previous:
            others = {c["employee"] for c in self.store.list_calls(user)
                      if c["employee_key"] != key and (c["employee_key"].split()[0] == key.split()[0])}
            if others:
                flags.append(f"“{employee}” was saved as a new employee. If this is the same person as "
                             f"{', '.join(sorted(others))}, resubmit with exactly that name to keep their calls "
                             f"together.")
        t0 = time.monotonic()
        analysis = analyze(self.llm, dept, employee, customer, turns, previous,
                           cust.earlier_promises(self.store, user, customer))
        elapsed = time.monotonic() - t0
        call = self.store.add_call(user, {
            "department": dept, "employee": employee, "employee_key": key, "customer": customer,
            "transcript": pend["body"], "turns": turns, "hash": digest, "analysis": analysis,
            "measures": measures(turns), "flags": flags, "elapsed": round(elapsed, 1), "kind": "call",
            "recording": pend.get("recording")})
        known = cust.get(self.store, user, cust.key_of(customer))
        new_promises = cust.save_commitments(self.store, user, call,
                                             next(iter(cust.meetings(self.store, user, known)), None) if known else None)
        na = analysis["next_action"]
        task_text = na["task"] or f"Review the follow-up email draft for {customer} and decide whether to send it."
        self.store.add_task(user, task_text, call_id=call["id"], employee=key, employee_name=employee,
                            when=na["when"])
        st.pop("pending", None)
        st["last_call"] = call["id"]
        self._save(user, st)
        trend = employee_trend(previous + [call], dept)
        tasks = self.store.list_tasks(user, call_id=call["id"])
        del trend, tasks  # the full analysis stays one tap away: `call C-1A2B`
        mine = [c for c in analysis.get("commitments", []) if c["who"] == "employee"]
        note = pend.get("speakers_note") or st.pop("speakers_note", "")
        self._save(user, st)
        r = reply(views.analysis_short(call, len(new_promises), len(mine) - len(new_promises), note),
                  ("Practise #1", f"practice {call['id']} 1"), ("Full analysis", f"call {call['id']}"),
                  ("Draft follow-up", f"Create follow-up drafts for {customer}"),
                  ("Schedule next", f"Schedule a meeting with {customer} next week")
                  if self._cal(user).connected() else ("Timeline", f"What happened with {customer}?"), card="What next?")
        pdf = report.call_report(call, demo.is_demo(user), note)
        return [{**r, "files": self.report_files(pdf, f"lango-call-{call['id']}")}]

    @staticmethod
    def report_files(pdf: bytes, name: str) -> list[dict]:
        """The PDF, and a picture of its first page for chat apps that show images but not PDFs."""
        files = [{"name": f"{name}.pdf", "mime": "application/pdf", "data": pdf}]
        png = report.preview_png(pdf)
        return ([{"name": f"{name}.png", "mime": "image/png", "data": png}] if png else []) + files

    def analyze_recording(self, user: str, result: dict, typed: str = "") -> list[dict]:
        """A call recording, already transcribed: the model says who is the employee and who the customer, then the
        call is analysed like a pasted transcript, in the sender's own workspace. If the speakers cannot be told
        apart, the transcript comes back for the person to label instead of being guessed."""
        segs = result.get("segments") or [{"start": 0.0, "text": result.get("text", "")}]
        lines = "\n".join(f"{i}. [{transcribe.ts(s['start'])}] {s['text']}" for i, s in enumerate(segs, 1))
        try:
            raw = ask_json(self.llm, prompts.LABEL_SYSTEM, f"<recording>\n{lines[:28000]}\n</recording>",
                           max_tokens=1500, temperature=0.0)
        except LLMError:
            raw = {}
        who = raw.get("speakers") if isinstance(raw.get("speakers"), list) else []
        ok = (len(who) == len(segs) and set(who) <= {"employee", "customer"} and len(set(who)) == 2
              and raw.get("confidence") in ("high", "medium"))
        if not ok:
            return [reply("🎧 I transcribed the recording but could not tell reliably who is speaking. Label each "
                          "`Speaker ?` line as `Employee` or `Customer`, then send it:\n\n```\n"
                          + transcribe.draft_transcript(result)[:20000] + "\n```")]
        dept = "service" if re.search(r"\bservice|support\b", typed, re.I) else \
            ("service" if raw.get("department") == "service" else "sales")
        emp = re.sub(r"[^\w .'-]", "", str(raw.get("employee_name") or ""))[:40].strip()
        cus = re.sub(r"[^\w .'-]", "", str(raw.get("customer_name") or ""))[:40].strip()
        me = (self._me(user) or {}).get("name") if not demo.is_demo(user) else None
        emp = emp or me or "Me"
        body = "\n".join(f"[{transcribe.ts(s['start'])}] {'Employee' if w == 'employee' else 'Customer'}: {s['text']}"
                         for s, w in zip(segs, who))
        root = self._mode(user)
        root["welcomed"] = True
        self._set_mode(user, root, "own")
        st = self.store.get_state(user)
        secs = int(result.get("seconds") or 0)
        length = f"{secs // 60} min {secs % 60} s" if secs >= 60 else f"{secs} s"
        st["speakers_note"] = (f"🎧 From a {length} recording. Who said what was "
                               f"worked out by AI ({raw['confidence']} confidence); quotes are the transcribed words.")
        self._save(user, st)
        text = f"analyze {dept}\nEmployee: {emp}\nCustomer: {cus or 'Customer'}\nTranscript:\n{body}"
        return self.handle(user, text)

    # ---------- records ----------

    def _pick_call(self, user: str, st: dict, call_id: str | None) -> dict | None:
        if call_id:
            return self.store.get_call(user, call_id)
        if st.get("last_call"):
            call = self.store.get_call(user, st["last_call"])
            if call:
                return call
        calls = self.store.list_calls(user)
        return calls[-1] if calls else None

    def _call_record(self, user: str, call_id: str) -> list[dict]:
        call = self.store.get_call(user, call_id)
        if not call:
            return [reply(f"There is no call {call_id} in this workspace. `history` lists the saved calls.")]
        same = self.store.list_calls(user, call["employee_key"], call["department"])
        upto = [c for c in same if c["created_at"] <= call["created_at"] or c["id"] == call["id"]]
        upto = [c for c in upto if c["id"] != call["id"]] + [call]
        trend = employee_trend(upto, call["department"])
        tasks = self.store.list_tasks(user, call_id=call["id"])
        practices = self.store.list_practices(user, call_id=call["id"])
        return [reply(render.analysis_part(call, len(upto), saved_view=True) + "\n\n" + render.transcript_block(call)),
                reply(render.coaching_part(call, trend)),
                reply(render.followup_part(call, tasks, practices, hints=False),
                      ("Practise priority 1", f"practice {call['id']} 1"),
                      (f"{call['employee']}'s development", f"employee {call['employee']}"))]

    def _employee_groups(self, user: str) -> list[tuple[str, str, list[dict]]]:
        groups: dict[tuple[str, str], list[dict]] = {}
        for c in self.store.list_calls(user):
            groups.setdefault((c["employee_key"], c["department"]), []).append(c)
        return [(calls[-1]["employee"], dept, calls) for (_, dept), calls in groups.items()]

    def _find_employees(self, user: str, query: str, loose: bool = False) -> list[tuple[str, str, list[dict]]]:
        q = employee_key(re.sub(r"[^\w\s.'-]", " ", query))
        if not q:
            return []
        groups = self._employee_groups(user)
        exact = [g for g in groups if employee_key(g[0]) == q]
        if exact:
            return exact
        if loose:  # the name appears somewhere in a longer sentence
            words = set(q.split())
            return [g for g in groups if employee_key(g[0]) in q or employee_key(g[0]).split()[0] in words]
        return [g for g in groups if q in employee_key(g[0]).split() or employee_key(g[0]).startswith(q)]

    def _employee_views(self, user: str, groups: list[tuple[str, str, list[dict]]]) -> list[dict]:
        out = []
        for name, dept, calls in groups:
            key = calls[-1]["employee_key"]
            practices = [p for p in self.store.list_practices(user, employee=key) if p["department"] == dept]
            call_ids = {c["id"] for c in calls}
            tasks = [t for t in self.store.list_tasks(user, employee=key) if t.get("call_id") in call_ids]
            out.append(reply(render.employee_view(name, dept, calls, employee_trend(calls, dept), practices, tasks),
                             ("Latest call record", f"call {calls[-1]['id']}"), ("Manager view", "manager")))
        return out

    # ---------- practice ----------

    def _practice_start(self, user: str, st: dict, text: str, call_id: str | None, n: int, again: bool) -> list[dict]:
        if again and not call_id:
            done = self.store.list_practices(user)
            if done and done[-1].get("customer_key"):  # repeat the practice with the same customer and skill
                last = done[-1]
                return self.act_train(user, st, text, customer_key=last["customer_key"],
                                      keys=((last["department"], last["focus"]["criterion"]),))
            if done:
                call_id, n = done[-1]["call_id"], n or done[-1]["focus"].get("n", 1)
        call = self._pick_call(user, st, call_id)
        if not call:
            return [reply("There is no saved call to practise from yet. Send a transcript first: the practice is "
                          "built from the employee's own call." if not call_id else
                          f"There is no call {call_id} in this workspace.")]
        top3 = call["analysis"]["top3"]
        if not top3:
            return [reply(f"Call {call['id']} has no coaching priority to practise.")]
        n = n if 1 <= n <= len(top3) else 1
        top = top3[n - 1]
        r = call["analysis"]["rubric"][top["criterion"]]
        ev = top["ev"] if top["ev"] and top["ev"]["role"] == "employee" else \
            r["ev"] if r["ev"] and r["ev"]["role"] == "employee" else None
        focus = {"criterion": top["criterion"], "label": criterion(call["department"], top["criterion"]).label,
                 "title": top["title"], "why": top["why"] or r["why"], "quote": ev["quote"] if ev else "",
                 "line": ev["line"] if ev else 0, "score": r["score"], "n": n}
        earlier = [p for p in self.store.list_practices(user, call_id=call["id"])
                   if p["focus"]["criterion"] == top["criterion"]]
        scored = [p["evaluation"]["focus_score"] for p in earlier
                  if p["status"] == "evaluated" and p["evaluation"]["focus_score"] is not None]
        difficulty = difficulty_for(r["score"], scored[-1] if scored else None)
        st["retry"] = text
        self._save(user, st)
        t0 = time.monotonic()
        scenario = build_scenario(self.llm, call, focus, difficulty, [p["scenario"]["title"] for p in earlier])
        p = self.store.add_practice(user, {
            "call_id": call["id"], "employee": call["employee"], "employee_key": call["employee_key"],
            "department": call["department"], "focus": focus, "scenario": scenario, "status": "active",
            "turns": [{"role": "customer", "text": scenario["opening_line"]}], "hints": [],
            "attempt": len(earlier) + 1, "difficulty": difficulty, "setup_elapsed": round(time.monotonic() - t0, 1)})
        st.pop("retry", None)
        st["practice"] = p["id"]
        self._save(user, st)
        return [reply(views.train_short(p, demo.is_demo(user), call["id"])),
                reply(f"**{scenario['customer_name']}:** {scenario['opening_line']}", *PRACTICE_BUTTONS, card=YOUR_TURN)]

    # Requests that never belong inside a role-play: they close an open practice and are done straight away.
    LEAVE_PRACTICE = {"guide", "demo", "own", "brief", "report", "integrations", "connect_calendar", "analyze_sample",
                      "inbox", "meetings", "schedule", "send_email", "sample", "customers", "week"}

    def _leave_practice(self, ws: str, st: dict, text: str, hit) -> str | None:
        """Closes the open practice when the message is a new request, or when the practice was left idle for a
        while. Returns the note to show ("" if nothing was open), or None when the message
        belongs to the practice."""
        p = self.store.get_practice(ws, st["practice"])
        if not p or p["status"] != "active":
            st.pop("practice", None)
            self._save(ws, st)
            return ""
        low = " ".join(text.lower().split())
        last = p.get("last_at") or p.get("started_at") or now_iso()
        idle = (datetime.now(timezone.utc) - datetime.fromisoformat(last.replace("Z", "+00:00"))).total_seconds()
        name = hit[0] if hit else ""
        leaving = (idle > PRACTICE_IDLE_SECONDS or name in self.LEAVE_PRACTICE or self._is_intake(text) or (
            name and name not in ("train", "hear") and intents.is_command(text)
            and re.search(r"\b(my|me|i|today)\b", low)))
        if not leaving:
            return None
        p["status"], p["ended_at"] = "abandoned", now_iso()
        self.store.save_practice(ws, p)
        st.pop("practice", None)
        self._save(ws, st)
        return f"Closed your practice with {p['scenario']['customer_name']} (no feedback)."

    def _in_practice(self, user: str, st: dict, text: str) -> list[dict]:
        p = self.store.get_practice(user, st["practice"])
        if not p or p["status"] != "active":
            st.pop("practice", None)
            self._save(user, st)
            return self._route(user, st, text)
        name = p["scenario"]["customer_name"]
        low = " ".join(text.lower().split()).strip(" .!`*")
        buttons = PRACTICE_BUTTONS
        if low in END_WORDS:
            return self._practice_end(user, st, p)
        if low in ("quit", "cancel", "exit", "leave", "abandon", "quit practice"):
            p["status"], p["ended_at"] = "abandoned", now_iso()
            self.store.save_practice(user, p)
            st.pop("practice", None)
            self._save(user, st)
            return [reply(f"Practice {p['id']} was closed without feedback. It stays in the history as "
                          f"“left without feedback”.", ("Practise again", "practice again"), ("Menu", "menu"))]
        if low in ("hint", "give me a hint", "help me", "i am stuck", "i'm stuck", "stuck"):
            if len(p["hints"]) >= MAX_HINTS:
                return [reply(f"💡 *You have used all {MAX_HINTS} hints for this practice. Give it your best reply, "
                              f"or `end` for feedback.*", *buttons)]
            hint = practice_hint(self.llm, p)
            p["hints"].append(hint)
            p["last_at"] = now_iso()
            self.store.save_practice(user, p)
            return [reply(f"💡 *Hint ({len(p['hints'])} of {MAX_HINTS}, not part of the conversation):* {hint}",
                          *buttons)]
        if low in ("help", "?", "retry") or low in MENU_WORDS or CALL_RE.match(low) or PRACTICE_RE.match(low) \
                or intents.is_command(text):
            return [reply(f"*You are in practice {p['id']} with {name}. Say or type what you would say to the customer. "
                          f"`hint` gives one pointer, `end` finishes and gives feedback, `quit` leaves without "
                          f"feedback.*", *buttons)]
        if len(text) > 1500:
            return [reply("*That reply is very long for a spoken call. Please keep it under 1,500 characters.*",
                          *buttons)]
        said = " ".join(text.split())
        trial = {**p, "turns": p["turns"] + [{"role": "employee", "text": said}]}
        answer = customer_reply(self.llm, trial)  # if this fails nothing is saved and the employee can resend
        p["turns"] = trial["turns"] + [{"role": "customer", "text": answer}]
        p["last_at"] = now_iso()
        self.store.save_practice(user, p)
        out = [reply(f"**{name}:** {answer}", *buttons, card=YOUR_TURN)]
        if sum(1 for t in p["turns"] if t["role"] == "employee") >= MAX_PRACTICE_REPLIES:
            out.append(reply(f"*Coach note: this practice has reached {MAX_PRACTICE_REPLIES} replies. Reply `end` "
                             f"for your feedback.*", ("End and get feedback", "end")))
        return out

    def _practice_end(self, user: str, st: dict, p: dict) -> list[dict]:
        if not any(t["role"] == "employee" for t in p["turns"]):
            return [reply("*You have not said anything to the customer yet, so there is nothing to give feedback "
                          "on. Type a reply, or `quit` to leave without feedback.*", ("Hint", "hint"))]
        call = self.store.get_call(user, p["call_id"])
        t0 = time.monotonic()
        p["evaluation"] = evaluate_practice(self.llm, call, p)
        p["elapsed"] = round(time.monotonic() - t0, 1)
        p["status"], p["ended_at"] = "evaluated", now_iso()
        self.store.save_practice(user, p)
        ne = p["evaluation"]["next_exercise"]
        task = self.store.add_task(user, f"{ne['title']}: {ne['instructions']}", call_id=call["id"],
                                   employee=p["employee_key"], employee_name=p["employee"], kind="practice exercise")
        st.pop("practice", None)
        st["last_call"] = call["id"]
        self._save(user, st)
        out = [reply(views.feedback_short(p, task), ("Practise again", "practice again"),
                     ("Full feedback", f"practice {p['id']}"), ("My report", "send my performance report"),
                     card="What next?")]
        return self.guide_after(user, "train", out)
