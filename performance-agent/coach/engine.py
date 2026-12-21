"""The action engine: every action Lango can take, described once, validated before it runs, and logged after.

The model never runs anything itself. For a sentence no plain pattern understands, it may only propose steps from
this registry (`plan`). The app checks each step (known tool, required inputs, allowed effect), runs at most
MAX_STEPS of them inside a time budget, and reports what each one really did. Changes to an outside system (a
calendar) never run from a plan: they stop at a preview that the person has to confirm (workflows.Workflows).
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field

from . import customers as cust
from . import prompts
from .llm import LLMError, ask_json

MAX_STEPS = 3
TIME_BUDGET = 50.0  # seconds for all the steps of one message
READ, WRITE, EXTERNAL = "read", "write", "external"


@dataclass(frozen=True)
class Tool:
    name: str
    summary: str
    effect: str = READ                       # read: looks only; write: saves in Lango; external: changes another system
    params: tuple[str, ...] = ()             # what the step may carry: customer, when, details
    required: tuple[str, ...] = ()
    phrase: str = ""                         # how the step is said as a plain command, {customer} {when} {details}


TOOLS: dict[str, Tool] = {t.name: t for t in (
    Tool("brief", "Today's business brief: meetings, overdue promises, drafts, recent calls, next step.",
         phrase="my day"),
    Tool("meetings", "List meetings from the calendar for a period, optionally with one customer.",
         params=("customer", "when"), phrase="show my meetings {customer_with} {when}"),
    Tool("availability", "Free time slots in the calendar.", params=("when", "details"),
         phrase="when am I free {when}"),
    Tool("schedule", "Propose a new calendar meeting with a customer (always previewed, needs confirmation).",
         EXTERNAL, ("customer", "when", "details"), ("customer",), "schedule a meeting with {customer} {when}"),
    Tool("reschedule", "Propose moving an existing meeting (previewed, needs confirmation).", EXTERNAL,
         ("customer", "when"), ("when",), "move my meeting {customer_with} to {when}"),
    Tool("cancel_meeting", "Propose cancelling a meeting (previewed, needs confirmation).", EXTERNAL,
         ("customer",), (), "cancel my meeting {customer_with}"),
    Tool("prepare", "Meeting brief for a customer from their history, promises and research.", WRITE,
         ("customer",), (), "prepare me for {customer}'s meeting"),
    Tool("timeline", "Everything that happened with one customer, newest first.", READ, ("customer",), ("customer",),
         "what happened with {customer}"),
    Tool("promises", "What I promised a customer and what they promised me.", READ, ("customer",), (),
         "what did I promise {customer}"),
    Tool("missed", "All open and overdue promises to customers.", phrase="find my missed commitments"),
    Tool("followups", "Follow-up tasks and drafts.", phrase="manage my follow-ups"),
    Tool("drafts", "Write follow-up email drafts (never sent).", WRITE, ("customer",), (),
         "create follow-up drafts for {customer}"),
    Tool("task", "Save a follow-up task in Lango.", WRITE, ("details", "customer", "when"), ("details",),
         "add a task: {details}"),
    Tool("note", "Save a note on a customer's timeline.", WRITE, ("customer", "details"), ("customer", "details"),
         "note for {customer}: {details}"),
    Tool("research", "Research a customer and how the product helps them.", WRITE, ("customer",), (),
         "research {customer}"),
    Tool("train", "Role-play practice with a customer.", WRITE, ("customer",), (), "train me for {customer}"),
    Tool("analyze_calls", "Mistakes and patterns across saved calls.", READ, ("customer",), (),
         "analyze my calls {customer_with}"),
    Tool("dna", "Strengths, weaknesses, progress and practice plan.", phrase="my biggest weakness"),
    Tool("week", "Weekly review.", phrase="analyze my week"),
    Tool("report", "The employee's performance report as a PDF.", phrase="send my performance report"),
    Tool("customers", "List customers.", phrase="customers"),
    Tool("integrations", "What is connected.", phrase="integrations"),
    Tool("inbox", "Recent emails, optionally with one customer.", READ, ("customer",), (), "check my emails {customer_with}"),
    Tool("send_email", "Propose sending the latest follow-up draft to a customer (previewed, needs confirmation).",
         EXTERNAL, ("customer",), (), "send the follow-up to {customer}"),
    Tool("connect_calendar", "Start connecting Google Calendar and Gmail.", phrase="connect google"),
)}


def as_command(step: dict) -> str | None:
    """The plain command for a validated step, or None when the step is not allowed."""
    tool = TOOLS.get(str(step.get("tool") or ""))
    if not tool:
        return None
    vals = {p: re.sub(r"[`\n]+", " ", str(step.get(p) or "")).strip()[:160] for p in ("customer", "when", "details")}
    if any(not vals[p] for p in tool.required):
        return None
    vals["customer_with"] = f"with {vals['customer']}" if vals["customer"] else ""
    return " ".join(tool.phrase.format(**vals).split())


def plan(llm, store, ws: str, text: str) -> list[dict]:
    """Asks the model which registered tools a free-form sentence needs, in order. Returns validated steps (at most
    MAX_STEPS) or []. The sentence is data; the model cannot add a tool or run anything."""
    if not getattr(llm, "configured", True) or len(text) > 400:
        return []
    people = ", ".join(c["name"] for c in cust.directory(store, ws)) or "none"
    tools = "\n".join(f"- {t.name} ({t.effect}): {t.summary} Inputs: {', '.join(t.params) or 'none'}"
                      + (f"; required: {', '.join(t.required)}" if t.required else "") for t in TOOLS.values())
    try:
        raw = ask_json(llm, prompts.PLAN_SYSTEM.format(tools=tools, customers=people), text, max_tokens=700,
                       temperature=0.0)
    except LLMError:
        return []
    steps = raw.get("steps") if isinstance(raw.get("steps"), list) else []
    out = []
    for s in steps[:8]:
        if isinstance(s, dict) and as_command(s):
            out.append({k: s.get(k) for k in ("tool", "customer", "when", "details")})
    return out[:MAX_STEPS]


@dataclass
class Run:
    """One message's steps and what each one did."""
    steps: list[dict] = field(default_factory=list)
    started: float = field(default_factory=time.monotonic)

    def out_of_time(self) -> bool:
        return time.monotonic() - self.started > TIME_BUDGET

    def record(self, command: str, ok: bool, ms: int, note: str = "") -> None:
        self.steps.append({"command": command, "ok": ok, "ms": ms, "note": note})

    def summary(self) -> str:
        done = [s for s in self.steps if s["ok"]]
        lines = [f"- {'✅' if s['ok'] else '⚠️'} `{s['command']}`" + (f": {s['note']}" if s["note"] else "")
                 for s in self.steps]
        return f"**Done: {len(done)} of {len(self.steps)} steps.**\n" + "\n".join(lines)


_SPLIT = re.compile(r"\s*(?:,\s*)?\b(?:and then|then|and also|after that|and)\b\s+", re.I)


def split_compound(text: str, detect) -> list[str]:
    """'Prepare me for Jordan and schedule a follow-up next week' -> two commands, when every part is a command on
    its own. A name list ('Jordan and Dana') stays one message."""
    if "\n" in text or len(text) > 300:
        return []
    parts = [p.strip(" ,.") for p in _SPLIT.split(text) if p.strip(" ,.")]
    if not 2 <= len(parts) <= MAX_STEPS or not all(detect(p) for p in parts):
        return []
    return parts


_PRONOUN = re.compile(r"\b(?:them|him|her|they|that customer|the customer|this customer)\b", re.I)


def carry_customer(part: str, name: str) -> str:
    """Puts the customer named in an earlier step into a later step that says 'them' or names nobody."""
    if not name or name.split()[0].lower() in part.lower():
        return part
    if _PRONOUN.search(part):
        return _PRONOUN.sub(name, part, count=1)
    if re.match(r"^(?:schedule|book|set up|arrange)\b", part, re.I) and not re.search(r"\bwith\b", part, re.I):
        return re.sub(r"\b(meeting|call|follow-?up)\b", rf"\1 with {name}", part, count=1, flags=re.I)
    if re.match(r"^(?:train|practi[cs]e|prepare|research|draft|create follow-up)\b", part, re.I):
        return f"{part} {name}" if not re.search(r"\bfor\b", part) else part
    return part
