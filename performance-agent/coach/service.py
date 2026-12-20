"""The conversation: what a message means, which step comes next, and what is saved.

One entry point, `handle(user, text)`, used by both the ASI:One agent and the browser interface. Routing is plain
code, so the same message always does the same thing. The model is only called to analyse a call, to build and play a
practice customer, to give a hint and to evaluate a practice."""
from __future__ import annotations

import re
import time

from . import render
from .analysis import (analyze, build_scenario, customer_reply, difficulty_for, evaluate_practice, practice_hint)
from .llm import LLM, LLMError
from .rubrics import criterion, dept_label, parse_department
from .store import Store, employee_key, now_iso
from .transcript import (CUSTOMER_LABELS, EMPLOYEE_LABELS, assign_roles, injection_lines, measures, parse_submission,
                         split_turns, transcript_hash)
from .trends import employee_trend, team_overview

MAX_INPUT = 30000
MAX_PRACTICE_REPLIES = 12
MAX_HINTS = 3
START_RE = re.compile(r"^(?:please\s+)?(?:(?:analy[sz]e|new call)\b.{0,40}|"
                      r"(?:sales|customer[\s-]*service|customer[\s-]*support|service|support)"
                      r"(?:\s+(?:call|transcript))?)\s*[:.]?$", re.I)
CALL_RE = re.compile(r"^(?:show |open |view )?(?:call |record )?(c-[0-9a-f]{4})$")
PRACTICE_RE = re.compile(r"^practi[cs]e(\s+again)?(?:\s+(?:call\s+)?(c-[0-9a-f]{4}))?"
                         r"(?:\s+(?:priority\s+)?#?([123]))?$")
MENU_WORDS = {"history", "calls", "manager", "team", "dashboard", "tasks", "employees", "records"}


def _is_name(label: str) -> bool:
    """True when a speaker label looks like a person's name rather than 'Agent', 'A' or 'Speaker 1'."""
    low = label.lower()
    return (len(label) >= 3 and low not in EMPLOYEE_LABELS and low not in CUSTOMER_LABELS
            and not re.search(r"\d", label) and not low.startswith(("speaker", "person", "caller")))


def reply(text: str, *buttons: tuple[str, str], card: str | None = None) -> dict:
    """One message. `buttons` are shortcuts for typed commands. `card` asks chat clients that support cards
    (ASI:One) to show the buttons as a card with this title; the text always works on its own."""
    return {"text": text, "card": card, "buttons": [{"label": label, "send": send} for label, send in buttons]}


class CoachService:
    def __init__(self, store: Store, llm: LLM):
        self.store, self.llm = store, llm

    # ---------- entry point ----------

    def handle(self, user: str, text: str, selection: dict | None = None) -> list[dict]:
        text = (text or "").strip()
        if selection:
            text = self._selection_text(selection) or text
        if not text:
            return []
        if len(text) > MAX_INPUT:
            return [reply(f"That message is too long ({len(text):,} characters). Please send at most {MAX_INPUT:,}.")]
        st = self.store.get_state(user)
        try:
            if st.get("practice"):
                return self._in_practice(user, st, text)
            return self._route(user, st, text)
        except LLMError as e:
            return [reply(f"⚠️ {e}\n\nNothing was saved from that step. Reply `retry` to try again.",
                          ("Retry", "retry"))]

    def working_notice(self, user: str, text: str) -> str | None:
        """A short 'working on it' line for slow steps, so a chat client is not left silent."""
        if self.store.get_state(user).get("practice"):
            return None
        if len(split_turns(parse_submission(text or "")["body"])) >= 2:
            return "Reading the call. Analysis usually takes under a minute."
        return None

    VIEW_RE = re.compile(r"^(history|manager|employees|tasks|rubric( sales| service)?|call c-[0-9a-f]{4}|"
                         r"practice p-[0-9a-f]{4}|"
                         r"employee .{1,60}|(done|reopen) t-[0-9a-f]{4})$")

    def view(self, user: str, command: str) -> list[dict]:
        """Read-only pages for the browser tabs (history, manager and so on). Works during a practice too,
        and never calls the model."""
        first = " ".join((command or "").split())
        low = first.lower()
        if not self.VIEW_RE.match(low):
            return [reply("That page is not available.")]
        return self._command(user, dict(self.store.get_state(user)), first, low) or []

    def status(self, user: str) -> dict:
        st = self.store.get_state(user)
        practice = self.store.get_practice(user, st["practice"]) if st.get("practice") else None
        if practice and practice["status"] != "active":
            practice = None
        return {"practice": {"id": practice["id"], "customer": practice["scenario"]["customer_name"],
                             "focus": practice["focus"]["label"]} if practice else None,
                "calls": len(self.store.list_calls(user)), "model_ready": bool(getattr(self.llm, "configured", True))}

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
        return [reply("I did not understand that. Send a call transcript to analyse it, or use one of these: "
                      "`history`, `employees`, `manager`, `tasks`, `practice`, `help`.",
                      ("Help", "help"), ("Call history", "history"))]

    def _command(self, user: str, st: dict, first: str, low: str) -> list[dict] | None:
        if low in ("help", "hi", "hello", "hey", "start", "menu", "?", "what can you do", "commands"):
            return [reply(render.HELP, ("Sales rubric", "rubric sales"), ("Customer Service rubric", "rubric service"),
                          ("Call history", "history"))]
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
        if low in ("tasks", "task list", "follow-ups", "followups", "follow ups", "todo", "to do"):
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
        for k in ("department", "employee", "customer"):
            if p[k]:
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
        analysis = analyze(self.llm, dept, employee, customer, turns, previous)
        elapsed = time.monotonic() - t0
        call = self.store.add_call(user, {
            "department": dept, "employee": employee, "employee_key": key, "customer": customer,
            "transcript": pend["body"], "turns": turns, "hash": digest, "analysis": analysis,
            "measures": measures(turns), "flags": flags, "elapsed": round(elapsed, 1)})
        na = analysis["next_action"]
        task_text = na["task"] or f"Review the follow-up email draft for {customer} and decide whether to send it."
        self.store.add_task(user, task_text, call_id=call["id"], employee=key, employee_name=employee,
                            when=na["when"])
        st.pop("pending", None)
        st["last_call"] = call["id"]
        self._save(user, st)
        trend = employee_trend(previous + [call], dept)
        tasks = self.store.list_tasks(user, call_id=call["id"])
        return [reply(render.analysis_part(call, len(previous) + 1)),
                reply(render.coaching_part(call, trend)),
                reply(render.followup_part(call, tasks, []),
                      ("Practise priority 1", f"practice {call['id']} 1"), ("Call history", "history"),
                      ("Manager view", "manager"), card="What next?")]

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
        return [reply(render.practice_brief(p, call)),
                reply(f"**{scenario['customer_name']}:** {scenario['opening_line']}")]

    def _in_practice(self, user: str, st: dict, text: str) -> list[dict]:
        p = self.store.get_practice(user, st["practice"])
        if not p or p["status"] != "active":
            st.pop("practice", None)
            self._save(user, st)
            return self._route(user, st, text)
        name = p["scenario"]["customer_name"]
        low = " ".join(text.lower().split()).strip(" .!`*")
        buttons = (("Hint", "hint"), ("End practice and get feedback", "end"))
        if low in ("end", "end practice", "finish", "done", "stop", "end call", "feedback", "end the practice",
                   "end practice and get feedback"):
            return self._practice_end(user, st, p)
        if low in ("quit", "cancel", "exit", "leave", "abandon", "quit practice"):
            p["status"], p["ended_at"] = "abandoned", now_iso()
            self.store.save_practice(user, p)
            st.pop("practice", None)
            self._save(user, st)
            return [reply(f"Practice {p['id']} was closed without feedback. It stays in the history as "
                          f"“left without feedback”.")]
        if low in ("hint", "give me a hint", "help me", "i am stuck", "i'm stuck", "stuck"):
            if len(p["hints"]) >= MAX_HINTS:
                return [reply(f"💡 *You have used all {MAX_HINTS} hints for this practice. Give it your best reply, "
                              f"or `end` for feedback.*", *buttons)]
            hint = practice_hint(self.llm, p)
            p["hints"].append(hint)
            self.store.save_practice(user, p)
            return [reply(f"💡 *Hint ({len(p['hints'])} of {MAX_HINTS}, not part of the conversation):* {hint}",
                          *buttons)]
        if low in ("help", "?", "retry") or low in MENU_WORDS or CALL_RE.match(low) or PRACTICE_RE.match(low):
            return [reply(f"*You are in practice {p['id']} with {name}. Type what you would say to the customer. "
                          f"`hint` gives one pointer, `end` finishes and gives feedback, `quit` leaves without "
                          f"feedback.*", *buttons)]
        if len(text) > 1500:
            return [reply("*That reply is very long for a spoken call. Please keep it under 1,500 characters.*",
                          *buttons)]
        said = " ".join(text.split())
        trial = {**p, "turns": p["turns"] + [{"role": "employee", "text": said}]}
        answer = customer_reply(self.llm, trial)  # if this fails nothing is saved and the employee can resend
        p["turns"] = trial["turns"] + [{"role": "customer", "text": answer}]
        self.store.save_practice(user, p)
        out = [reply(f"**{name}:** {answer}")]
        if sum(1 for t in p["turns"] if t["role"] == "employee") >= MAX_PRACTICE_REPLIES:
            out.append(reply(f"*Coach note: this practice has reached {MAX_PRACTICE_REPLIES} replies. Reply `end` "
                             f"for your feedback.*", ("End practice and get feedback", "end")))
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
        return [reply(render.practice_feedback(p, call, task),
                      ("Practise again", "practice again"), ("Call record", f"call {call['id']}"),
                      (f"{p['employee']}'s development", f"employee {p['employee']}"), card="What next?")]
