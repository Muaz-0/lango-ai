"""Shared fixtures. Every test here is a MOCK test: the model is replaced by FakeLLM (no network, no key)."""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("AGENT_SEED_PHRASE", "test seed phrase for the lango performance coach unit tests only")

from coach.llm import LLMError  # noqa: E402
from coach.service import CoachService  # noqa: E402
from coach.store import Store  # noqa: E402

SALES_1 = """analyze sales
Employee: Alex Chen
Customer: Jordan Lee
Transcript:
Customer: We are looking for a way to improve how quickly our team follows up with new leads.
Employee: Absolutely. Our platform has dashboards, automation, analytics, and lots of features that can help.
Customer: We already have a CRM. How would this fit into our current workflow?
Employee: It should integrate with your CRM. We have many integrations.
Customer: How much does it cost?
Employee: The price is a little high, but I can give you a 20% discount if you sign up today.
Customer: I need to discuss this with my team first.
Employee: Okay, I'll send you some information."""

SALES_2 = """analyze sales
Employee: Alex Chen
Customer: Morgan
Transcript:
Customer: We are considering your service, but we are not sure whether it will solve our problem.
Employee: Absolutely. Let me show you all the features we offer.
Customer: Our main problem is that our sales team does not follow up consistently.
Employee: Yes, our platform has automation and reporting.
Customer: We are also concerned about the cost.
Employee: I can offer you a discount.
Customer: We are comparing a few providers.
Employee: No problem. Let me know when you decide."""

SERVICE_1 = """analyze service
Employee: Taylor
Customer: Casey
Transcript:
Customer: I was charged twice for my subscription, and I need someone to fix this.
Employee: You should check your billing page and try updating your payment method.
Customer: I already checked. The two charges are both showing on my bank statement.
Employee: Okay, then you may need to contact billing.
Customer: Can you help me with that? I have already contacted support once.
Employee: You can submit another ticket. Someone should get back to you."""


def _lines(user: str, role: str, tag: str = "transcript") -> list[str]:
    m = re.search(rf"<{tag}>\n(.*?)\n</{tag}>", user, re.S)
    body = m.group(1) if m else user
    return re.findall(rf"^[LP]\d+ {role}[^:]*: (.*)$", body, re.M)


class FakeLLM:
    """Answers by task. `fail` makes a task (or 'all') raise; `overrides` replaces a task's answer."""
    configured = True

    def __init__(self):
        self.calls: list[str] = []
        self.systems: list[str] = []
        self.users: list[str] = []
        self.fail: str | None = None
        self.overrides: dict = {}
        self.low_keys: set[str] | None = None  # criteria to score 1; others 3

    def complete(self, system, messages, *, json_mode=False, max_tokens=1200, temperature=0.3):
        task = re.search(r"TASK: ([A-Z ]+)", system).group(1).strip()
        self.calls.append(task)
        self.systems.append(system)
        self.users.append(messages[0]["content"])
        if self.fail in (task, "all"):
            raise LLMError("The model took too long to answer. Please try again.")
        if task in self.overrides:
            v = self.overrides[task]
            return v(system, messages) if callable(v) else v
        return getattr(self, "_" + task.lower().replace(" ", "_"))(system, messages)

    def _score_the_call(self, system, messages):
        user = messages[0]["content"]
        keys = re.findall(r"^- (\w+): ", user, re.M)
        emp = _lines(user, "EMPLOYEE")
        low = self.low_keys if self.low_keys is not None else set(keys[:4])
        rubric = {}
        for i, k in enumerate(keys):
            rubric[k] = {"score": 1 if k in low else 3, "why": f"Reason for {k}.", "quote": emp[i % len(emp)],
                         "line": 0, "absence": "", "missing": ""}
        rubric[keys[4]] = {"score": 4, "why": "Looks fine.", "quote": "This sentence is not in the call at all.",
                           "line": 9, "absence": "", "missing": ""}
        rubric[keys[5]] = {"score": None, "why": "", "quote": "", "line": 0, "absence": "",
                           "missing": "The transcript does not show this."}
        rubric[keys[6]] = {"score": 1, "why": "Never done.", "quote": "", "line": 0,
                           "absence": "The employee never did this.", "missing": ""}
        return json.dumps({"rubric": rubric})

    def _review_the_call(self, system, messages):
        user = messages[0]["content"]
        keys = re.findall(r"^- (\w+): ", user, re.M)
        emp, cust = _lines(user, "EMPLOYEE"), _lines(user, "CUSTOMER")
        return json.dumps({
            "summary": "The customer described a need. The employee seemed nervous. The employee answered briefly.",
            "customer": {"needs": [{"point": "Wants help", "quote": cust[0]},
                                   {"point": "Wants a pony", "quote": "I would like a pony please."}],
                         "problems": [{"point": "A stated problem", "quote": cust[1]}],
                         "expectations": [], "objections": [{"point": "A concern", "quote": cust[-1]}]},
            "outcome": {"status": "confirmed_resolved", "note": "", "quote": "Great, that fixed it, thank you."},
            "strengths": [{"point": "Invented strength", "quote": "I completely understand your situation."}],
            "weaknesses": [{"point": "Did not explore the need", "quote": emp[0], "criterion": keys[0]}],
            "missed": [{"customer_said": cust[0], "missed": "No follow-up question", "ask_instead": "What happens today?"}],
            "ineffective": [{"employee_said": emp[-1], "why": "Vague", "better": "I will call you on Tuesday."},
                            {"employee_said": "We guarantee results.", "why": "x", "better": "y"}]})

    def _coach_the_employee(self, system, messages):
        user = messages[0]["content"]
        keys = re.findall(r"^- (\w+): ", user, re.M)
        emp = _lines(user, "EMPLOYEE")
        out = {
            "recommendations": {k: f"Advice for {k}." for k in re.findall(r'"(\w+)": "advice for', system)},
            "top3": [{"criterion": keys[0], "title": "Ask before you pitch", "why": "No questions were asked.",
                      "quote": emp[0], "drill": "Ask three open questions."},
                     {"criterion": "not a real criterion", "title": "x", "why": "x", "quote": "", "drill": ""}],
            "ideal_response": "Thanks for explaining. Can I ask what happens today when a lead comes in?",
            "email": {"subject": "Following up on our call", "body": "Hi,\n\nThank you for your time today.\n\n[Name]"},
            "next_action": {"task": "Send the follow-up email and propose a time to talk again.", "when": "within 24 hours"},
        }
        if "Earlier calls by" in user:
            prev_emp = re.findall(r"^L\d+ EMPLOYEE[^:]*: (.*)$", user.split("Earlier calls by", 1)[1], re.M)
            prev_id = re.search(r'<previous_call id="(C-\w+)"', user).group(1)
            out["vs_previous"] = {
                "recurring": [{"criterion": keys[0], "note": "Pitched again without asking.", "quote_now": emp[0],
                               "quote_before": prev_emp[0], "previous_call": prev_id}],
                "new": [], "improved": [], "coaching_update": "Same priority as before: ask first."}
        return json.dumps(out)

    def _extract_commitments(self, system, messages):
        user = messages[0]["content"]
        emp, cust = _lines(user, "EMPLOYEE"), _lines(user, "CUSTOMER")
        return json.dumps({
            "commitments": [{"who": "employee", "what": "Send information", "due": "tomorrow", "quote": emp[-1]},
                            {"who": "employee", "what": "Invented promise", "due": "", "quote": "I will fly to you."}],
            "unanswered": [{"topic": "A question", "quote": cust[min(1, len(cust) - 1)],
                            "reply_quote": emp[min(1, len(emp) - 1)]}]})

    def _find_patterns_across_conversations(self, system, messages):
        user = messages[0]["content"]
        convs = re.findall(r'<conversation id="(C-\w+)".*?Transcript:\n(.*?)\n</conversation>', user, re.S)
        emp = [(cid, re.findall(r"^L\d+ EMPLOYEE[^:]*: (.*)$", body, re.M)) for cid, body in convs]
        cus = [(cid, re.findall(r"^L\d+ CUSTOMER[^:]*: (.*)$", body, re.M)) for cid, body in convs]
        return json.dumps({
            "headline": "You pitch before you ask.",
            "repeated_mistakes": [
                {"title": "Pitching before asking", "criterion": "discovery", "explanation": "Seen twice.",
                 "fix": "Ask one question first.",
                 "evidence": [{"conversation": emp[0][0], "quote": emp[0][1][0]},
                              {"conversation": emp[1][0], "quote": emp[1][1][0]}]},
                {"title": "Claimed twice but quoted once", "criterion": "next_steps", "explanation": "x", "fix": "y",
                 "evidence": [{"conversation": emp[0][0], "quote": emp[0][1][-1]},
                              {"conversation": emp[1][0], "quote": "These words are in no conversation."}]},
                {"title": "Entirely invented", "criterion": "value", "explanation": "x", "fix": "y",
                 "evidence": [{"conversation": emp[0][0], "quote": "Nobody ever said this sentence."}]}],
            "seen_once": [],
            "repeated_objections": [{"objection": "Cost", "evidence": [{"conversation": cus[0][0], "quote": cus[0][1][-1]},
                                                                      {"conversation": cus[1][0], "quote": cus[1][1][-1]}]}],
            "not_explained": [{"topic": "Fit", "evidence": [{"conversation": cus[0][0], "quote": cus[0][1][1]}]}],
            "change_over_time": [{"skill": "Discovery", "direction": "same", "note": "No change.",
                                  "evidence": [{"conversation": emp[0][0], "quote": emp[0][1][0]},
                                               {"conversation": emp[-1][0], "quote": emp[-1][1][0]}]}],
            "practice_next": {"skill": "Discovery", "why": "It repeats.", "customer": ""}})

    def _report_verified_facts(self, system, messages):
        docs = re.findall(r'<document id="(S\d+)"[^>]*>\n(.*?)\n</document>', messages[0]["content"], re.S)
        first = lambda text: re.split(r"(?<=[.?!])\s+", text)[0]
        out = {"overview": [{"fact": "What the company is.", "source": docs[0][0], "quote": first(docs[0][1]), "also": []},
                            {"fact": "It has 900 staff.", "source": docs[0][0],
                             "quote": "The company employs nine hundred people worldwide.", "also": []}],
               "industry": [], "developments": [], "challenges": [], "conflicts": []}
        if len(docs) > 1:
            out["developments"] = [{"fact": "A recent development.", "source": docs[1][0], "quote": first(docs[1][1]),
                                    "also": []}]
            out["conflicts"] = [{"about": "the size of the company", "a": {"source": docs[0][0], "quote": first(docs[0][1])},
                                 "b": {"source": docs[1][0], "quote": first(docs[1][1])}}]
        return json.dumps(out)

    def _build_the_customer_strategy(self, system, messages):
        user = messages[0]["content"]
        m = re.search(r'<conversation id="(C-\w+)"[^>]*>\n(.*?)\n</conversation>', user, re.S)
        cus = re.findall(r"^L\d+ CUSTOMER[^:]*: (.*)$", m.group(2), re.M) if m else []
        needs = [{"need": "A stated need", "ref": m.group(1), "quote": cus[0]}] if cus else []
        return json.dumps({
            "stated_needs": needs + [{"need": "An invented need", "ref": "C-0000", "quote": "We need a rocket."}],
            "objections": [{"objection": "A stated objection", "ref": m.group(1), "quote": cus[-1]}] if cus else [],
            "hypotheses": [{"hypothesis": "They may be short of time", "based_on": "the history",
                            "confirm_by_asking": "How much time does this take today?"}],
            "product_fit": [{"need": "Faster closing", "capability": "P1", "why": "Saves time.", "show": "The report."},
                            {"need": "Loyalty cards", "capability": "P99", "why": "Invented.", "show": "x"}],
            "gaps": [{"need": "A loyalty programme", "limitation": "L1", "handle": "Say so plainly."}],
            "strategy": "Ask first, then show one thing.", "questions": ["What happens today?", "Who decides?"],
            "demo": ["The report"], "next_action": "Send the numbers."})

    def _prepare_the_meeting(self, system, messages):
        return json.dumps({
            "goal": "Agree the next step.", "opening": "Thanks for making time.",
            "questions": ["What matters most?", "Who decides?"],
            "show": [{"capability": "P1", "why": "It answers the main need."},
                     {"capability": "P77", "why": "Invented capability."}],
            "avoid": [{"weakness": 1, "instead": "Ask before offering."}, {"weakness": 9, "instead": "Invented."}],
            "if_they_say": [{"they_say": "It costs too much.", "you_say": "Compared with what?"}],
            "closing": "Propose a date."})

    def _draft_follow_up_emails(self, system, messages):
        names = re.findall(r'<customer name="([^"]+)">', messages[0]["content"])
        return json.dumps({"drafts": [{"customer": n, "subject": f"Following up, {n}",
                                       "body": f"Hi {n.split()[0]},\n\nHere is what I promised: [attachment]."}
                                      for n in names] + [{"customer": "Nobody Known", "subject": "x", "body": "y"}]})

    def _route_the_request(self, system, messages):
        return json.dumps({"intent": "none", "customer": ""})

    def _label_the_speakers(self, system, messages):
        n = len(re.findall(r"^\d+\. ", messages[0]["content"], re.M))
        return json.dumps({"department": "sales", "employee_name": "Riley", "customer_name": "Kim",
                           "confidence": "high", "speakers": ["employee" if i % 2 == 0 else "customer" for i in range(n)]})

    def _plan_the_actions(self, system, messages):
        return json.dumps({"steps": []})

    def _design_a_practice_customer(self, system, messages):
        return json.dumps({"title": "Lead follow-up at a clinic group", "customer_name": "Priya Nair",
                           "customer_role": "operations lead", "company": "Northside Clinics",
                           "situation": "Priya is looking at tools for patient enquiries. She has ten minutes.",
                           "hidden_facts": ["Budget is approved up to 800 a month", "Two people decide"],
                           "objections": ["We already use a booking tool"],
                           "behavior": "Short answers until asked a real question.",
                           "opening_line": "Hi, I have a few minutes. What did you want to show me?",
                           "success_criteria": ["Asks an open question first", "Confirms the problem", "Agrees a next step"]})

    def _play_the_customer(self, system, messages):
        last = messages[-1]["content"]
        return f"Customer: Okay. You said: {last[:40]}. Tell me more."

    def _give_one_hint(self, system, messages):
        return "Ask what happens today before you describe anything."

    def _evaluate_the_practice(self, system, messages):
        user = messages[0]["content"]
        emp = _lines(user, "EMPLOYEE", "practice_conversation")
        orig = _lines(user, "EMPLOYEE", "original_call")
        return json.dumps({
            "focus_score": 4, "focus_why": "Asked before pitching.", "focus_quote": emp[0],
            "improved": [{"point": "Opened with a question", "practice_quote": emp[0], "original_quote": orig[0]},
                         {"point": "Invented", "practice_quote": "I never said this.", "original_quote": ""}],
            "still_weak": [{"point": "No next step agreed", "practice_quote": emp[-1], "try_instead": "Shall we book Tuesday?"}],
            "repeated_mistake": [], "criteria_met": [{"criterion": "Asks an open question first", "met": True,
                                                       "practice_quote": emp[0]},
                                                      {"criterion": "Agrees a next step", "met": True,
                                                       "practice_quote": "not said"}],
            "vs_original": "In the call there were no questions. In practice there was one.",
            "next_exercise": {"title": "Close with a date", "instructions": "End three practice calls with a date."}})


@pytest.fixture(autouse=True)
def fixed_morning(monkeypatch):
    """Every test runs at 09:00 UTC today, so 'the next meeting' never depends on the hour the tests run."""
    from datetime import datetime, timezone
    monkeypatch.setenv("LANGO_NOW", datetime.now(timezone.utc).replace(hour=9, minute=0, second=0,
                                                                       microsecond=0).isoformat())


@pytest.fixture
def llm():
    return FakeLLM()


@pytest.fixture
def svc(tmp_path, llm):
    return CoachService(Store(str(tmp_path / "t.db")), llm)


def said(replies) -> str:
    return "\n\n".join(r["text"] for r in replies)


def full(svc, user, message_or_out) -> str:
    """What a person sees when they also tap the "Full …" button of a short reply (full analysis, full brief, full
    research, full feedback). Replies without one are returned as they are."""
    out = svc.handle(user, message_or_out) if isinstance(message_or_out, str) else message_or_out
    text = said(out)
    sends = [b["send"] for r in out for b in r.get("buttons", []) if b["label"].startswith("Full ")]
    return text + "".join("\n\n" + said(svc.handle(user, s)) for s in sends)
