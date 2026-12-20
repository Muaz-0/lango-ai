"""What the saved conversations add up to: repeated mistakes, the personal coaching profile, the moments worth
replaying, meeting briefs and follow-up drafts.

The counting is plain code. Where the model is used (patterns, meeting brief, drafts), every quote it returns is
checked against the conversation it names before anything is shown."""
from __future__ import annotations

import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from . import customers as cust
from . import prompts
from .analysis import _list, _s, _text
from .llm import LLM, LLMError, ask_json
from .research import history_block, product_block
from .rubrics import criteria, criterion, dept_label, resolve_key
from .transcript import find_quote, numbered

LOW, HIGH = 2, 4

# The ten skills of the personal profile, and the rubric criteria that feed each one.
DNA = (
    ("discovery", "Discovery questions", (("sales", "discovery"), ("sales", "questions"), ("sales", "qualification"),
                                          ("service", "diagnosis"))),
    ("listening", "Active listening", (("sales", "listening"), ("service", "listening"),
                                       ("service", "understanding"))),
    ("clarity", "Clarity", (("service", "clarity"), ("service", "accuracy"), ("sales", "solution_fit"))),
    ("empathy", "Empathy", (("service", "acknowledgement"), ("service", "de_escalation"))),
    ("value", "Explaining product value", (("sales", "value"), ("sales", "pain_points"))),
    ("objections", "Handling objections", (("sales", "objections"),)),
    ("negotiation", "Negotiation", (("sales", "pricing"),)),
    ("expectations", "Managing expectations", (("service", "escalation"), ("service", "ownership"))),
    ("closing", "Closing conversations", (("sales", "next_steps"), ("service", "resolution"))),
)
SKILL_WORDS = (  # words in a request -> criteria to practise, most specific first
    (("price", "pricing", "discount", "negotiat", "cost"), (("sales", "pricing"), ("sales", "objections"))),
    (("objection", "pushback", "push back", "competitor"), (("sales", "objections"), ("sales", "pricing"))),
    (("value",), (("sales", "value"),)),
    (("discovery", "question"), (("sales", "discovery"), ("sales", "questions"), ("service", "diagnosis"))),
    (("clos", "next step", "wrap"), (("sales", "next_steps"), ("service", "resolution"))),
    (("timeline", "expectation", "resolution", "ownership", "delay"), (("service", "resolution"),
                                                                       ("service", "ownership"))),
    (("empath", "acknowledg", "angry", "upset", "complain", "de-escalat"), (("service", "acknowledgement"),
                                                                             ("service", "de_escalation"))),
    (("listen",), (("sales", "listening"), ("service", "listening"))),
    (("technical", "integration", "fit"), (("sales", "solution_fit"),)),
)


def _stamp(call: dict, ev: dict | None) -> dict:
    return {**(ev or {}), "call": call["id"], "at": call["created_at"], "customer": call["customer"],
            "title": call.get("title") or ("Meeting" if call.get("kind") == "meeting" else "Call")}


# ---------- weak spots, counted from saved scores ----------

def weak_spots(calls: list[dict]) -> list[dict]:
    """Criteria scored 2 or under, grouped across conversations, most repeated first."""
    groups: dict[tuple[str, str], dict] = {}
    for call in calls:
        a, dept = call["analysis"], call["department"]
        for c in criteria(dept):
            r = a["rubric"][c.key]
            if r["score"] is None:
                continue
            g = groups.setdefault((dept, c.key), {"dept": dept, "key": c.key, "label": c.label, "drill": c.drill,
                                                  "low": [], "scored": 0, "top3": 0})
            g["scored"] += 1
            top = next((t for t in a["top3"] if t["criterion"] == c.key), None)
            g["top3"] += 1 if top else 0
            if r["score"] <= LOW:
                ev = (top or {}).get("ev") or r["ev"]
                g["low"].append({**_stamp(call, ev if ev and ev.get("role") == "employee" else None),
                                 "score": r["score"], "why": (top or {}).get("why") or r["why"],
                                 "title_text": (top or {}).get("title") or c.label})
    out = [g for g in groups.values() if g["low"]]
    return sorted(out, key=lambda g: (-len(g["low"]), -g["top3"], g["label"]))


def pick_focus(calls: list[dict], keys: tuple[tuple[str, str], ...] | None = None) -> tuple[dict, dict] | None:
    """Chooses what to practise: (weak spot, the conversation to practise from). With `keys`, only those criteria
    are considered, in the order given."""
    spots = weak_spots(calls)
    if keys:
        order = {k: i for i, k in enumerate(keys)}
        spots = sorted([s for s in spots if (s["dept"], s["key"]) in order],
                       key=lambda s: (-len(s["low"]), order[(s["dept"], s["key"])]))
    for spot in spots:
        quoted = [x for x in spot["low"] if x.get("quote")] or spot["low"]
        origin = max(quoted, key=lambda x: x["at"])
        return spot, next(c for c in calls if c["id"] == origin["call"])
    return None


def skill_keys(text: str) -> tuple[tuple[str, str], ...] | None:
    low = text.lower()
    for words, keys in SKILL_WORDS:
        if any(w in low for w in words):
            return keys
    return None


# ---------- patterns across conversations (model, then checked) ----------

def _conversation_block(c: dict) -> str:
    a = c["analysis"]
    found = [f"- priority: {t['title']} [{t['criterion']}]" for t in a["top3"]]
    found += [f"- weak line [{w['criterion'] or 'general'}]: \"{w['ev']['quote']}\"" for w in a["weaknesses"] if w["ev"]]
    found += [f"- promise by the {x['who']}: \"{x['ev']['quote']}\"" for x in a.get("commitments", [])]
    found += [f"- customer question left open: \"{x['ev']['quote']}\"" for x in a.get("unanswered", [])]
    return (f'<conversation id="{c["id"]}" date="{c["created_at"][:10]}" customer="{c["customer"]}" '
            f'type="{c.get("kind", "call")}" department="{dept_label(c["department"])}">\n'
            f"Already found in this conversation:\n" + ("\n".join(found) or "- nothing") +
            f"\nTranscript:\n{numbered(c['turns'], c['employee'], c['customer'])[:2600]}\n</conversation>")


def find_patterns(llm: LLM, calls: list[dict]) -> dict:
    """One model request over the saved conversations. An item counts as repeated only when its quotes were found in
    at least two different conversations; anything else is moved to 'seen once'."""
    t0 = time.monotonic()
    depts = sorted({c["department"] for c in calls})
    keys = "\n".join(f"{dept_label(d)} rubric keys: " + ", ".join(c.key for c in criteria(d)) for d in depts)
    raw = ask_json(llm, prompts.PATTERNS_SYSTEM.format(rules=prompts.RULES),
                   f"Employee: {calls[-1]['employee']}\n{keys}\n\n" + "\n".join(_conversation_block(c) for c in calls),
                   max_tokens=4000, temperature=0.2)
    by_id = {c["id"]: c for c in calls}

    def evidence(items, role) -> list[dict]:
        out, seen = [], set()
        for e in _list(items, 6):
            named = by_id.get(str(e.get("conversation") or "").strip().upper())
            for c in ([named] if named else list(by_id.values())):
                ev = find_quote(e.get("quote"), c["turns"], role)
                if ev and ev["role"] == role and (c["id"], ev["line"]) not in seen:
                    seen.add((c["id"], ev["line"]))
                    out.append(_stamp(c, ev))
                    break
        return sorted(out, key=lambda x: x["at"])

    def label_for(key_text, evs) -> str:
        for d in ([by_id[evs[0]["call"]]["department"]] if evs else []) + depts:
            k = resolve_key(d, key_text)
            if k:
                return criterion(d, k).label
        return ""

    out = {"headline": _s(raw.get("headline"), 260), "repeated": [], "seen_once": [], "objections": [],
           "objections_once": [], "not_explained": [], "changes": [], "n": len(calls), "calls": [c["id"] for c in calls]}
    for name in ("repeated_mistakes", "seen_once"):
        for it in _list(raw.get(name), 5):
            evs, title = evidence(it.get("evidence"), "employee"), _s(it.get("title"), 140)
            if not title or not evs:
                continue
            row = {"title": title, "skill": label_for(it.get("criterion"), evs),
                   "explanation": _s(it.get("explanation"), 260), "fix": _s(it.get("fix"), 260), "evs": evs}
            out["repeated" if len({e["call"] for e in evs}) >= 2 else "seen_once"].append(row)
    for it in _list(raw.get("repeated_objections"), 4):
        evs, text = evidence(it.get("evidence"), "customer"), _s(it.get("objection"), 200)
        if text and evs:
            out["objections" if len({e["call"] for e in evs}) >= 2 else "objections_once"].append(
                {"text": text, "evs": evs})
    for it in _list(raw.get("not_explained"), 4):
        evs, text = evidence(it.get("evidence"), "customer"), _s(it.get("topic"), 200)
        if text and evs:
            out["not_explained"].append({"text": text, "evs": evs})
    for it in _list(raw.get("change_over_time"), 4):
        evs = evidence(it.get("evidence"), "employee")
        if _s(it.get("skill")) and len({e["call"] for e in evs}) >= 2:
            out["changes"].append({"skill": _s(it.get("skill"), 80), "note": _s(it.get("note"), 260), "evs": evs,
                                   "direction": it.get("direction") if it.get("direction") in ("better", "worse", "same")
                                   else "same"})
    pn = raw.get("practice_next") if isinstance(raw.get("practice_next"), dict) else {}
    out["practice_next"] = {"skill": _s(pn.get("skill"), 80), "why": _s(pn.get("why"), 240),
                            "customer": _s(pn.get("customer"), 60)}
    out["elapsed"] = round(time.monotonic() - t0, 1)
    return out


# ---------- the moments worth hearing again ----------

def mistake_moments(calls: list[dict], keys: tuple[tuple[str, str], ...] | None = None, limit: int = 4) -> list[dict]:
    """The employee lines that most need rework, each with the customer line it answered, the time stamp printed in
    the transcript, and the recording address if the user supplied one."""
    rows = []
    for call in calls:
        a = call["analysis"]
        crit_at = {t["ev"]["line"]: t["criterion"] for t in a["top3"] if t["ev"]}
        crit_at.update({w["ev"]["line"]: w["criterion"] for w in a["weaknesses"] if w["ev"] and w["criterion"]
                        and w["ev"]["line"] not in crit_at})
        top_lines = [t["ev"]["line"] for t in a["top3"] if t["ev"]]
        for it in a["ineffective"]:
            line = it["ev"]["line"]
            key = crit_at.get(line)
            if keys and (call["department"], key) not in keys:
                continue
            before = next((t for t in reversed(call["turns"][:line - 1]) if t["role"] == "customer"), None)
            rows.append({**_stamp(call, it["ev"]), "why": it["why"], "better": it["better"],
                         "skill": criterion(call["department"], key).label if key else "",
                         "customer_said": before["text"] if before else "", "customer_ts": (before or {}).get("ts"),
                         "recording": call.get("recording"),
                         "rank": top_lines.index(line) if line in top_lines else 9})
    rows.sort(key=lambda r: (r["rank"], r["at"]), reverse=False)
    rows.sort(key=lambda r: r["at"], reverse=True)
    rows.sort(key=lambda r: r["rank"])
    return rows[:limit]


# ---------- personal coaching profile ----------

def communication_dna(calls: list[dict], practices: list[dict], commitment_tasks: list[dict],
                      now: date | None = None) -> dict:
    now = now or cust.today()
    rows = []
    for key, label, crits in DNA:
        per_call, worst, best = [], None, None
        for call in calls:
            scores = []
            for dept, ck in crits:
                if call["department"] != dept:
                    continue
                r = call["analysis"]["rubric"][ck]
                if r["score"] is None:
                    continue
                scores.append(r["score"])
                inst = {**_stamp(call, r["ev"] if r["ev"] and r["ev"].get("role") == "employee" else None),
                        "score": r["score"], "why": r["why"], "criterion": criterion(dept, ck).label}
                if inst["score"] <= 3 and (worst is None or (not inst.get("quote"), inst["score"]) <
                                           (not worst.get("quote"), worst["score"])):
                    worst = inst  # the lowest-scored moment that can be quoted
                if inst.get("quote") and (best is None or inst["score"] > best["score"]):
                    best = inst
            if scores:
                per_call.append({"call": call["id"], "at": call["created_at"], "score": sum(scores) / len(scores)})
        low = [x for x in per_call if x["score"] <= LOW]
        high = [x for x in per_call if x["score"] >= HIGH]
        status = ("none" if not per_call else "recurring" if len(low) >= 2 else "strength" if len(high) >= 2
                  else "weak_once" if low else "strong_once" if high else "mixed")
        done = sorted([p for p in practices if p["status"] == "evaluated"
                       and (p["department"], p["focus"]["criterion"]) in crits
                       and p["evaluation"]["focus_score"] is not None], key=lambda p: p["started_at"])
        rows.append({"key": key, "label": label, "status": status, "n": len(per_call),
                     "avg": round(sum(x["score"] for x in per_call) / len(per_call), 1) if per_call else None,
                     "first": round(per_call[0]["score"], 1) if len(per_call) > 1 else None,
                     "latest": round(per_call[-1]["score"], 1) if per_call else None,
                     "low": len(low), "high": len(high), "worst": worst,
                     "best": best if best and best["score"] >= HIGH else None,
                     "practices": [{"id": p["id"], "at": p["started_at"], "before": p["focus"].get("score"),
                                    "after": p["evaluation"]["focus_score"], "skill": p["focus"]["label"]}
                                   for p in done]})
    # Follow-up discipline is counted from commitments, not scored by the model.
    states = [cust.due_state(t, now) for t in commitment_tasks]
    kept = sum(1 for s, _ in states if s == "done")
    overdue = [t for t, (s, _) in zip(commitment_tasks, states) if s == "overdue"]
    rows.append({"key": "followup", "label": "Follow-up discipline", "n": len(commitment_tasks), "avg": None,
                 "status": ("none" if not commitment_tasks else "recurring" if len(overdue) >= 2
                            else "weak_once" if overdue else "strength" if kept >= 2 else "mixed"),
                 "kept": kept, "overdue": overdue, "open": len(commitment_tasks) - kept - len(overdue),
                 "practices": [], "worst": None, "best": None, "low": len(overdue), "high": kept,
                 "first": None, "latest": None})
    order = {"recurring": 0, "weak_once": 1, "mixed": 2, "strong_once": 3, "strength": 4, "none": 5}
    rows.sort(key=lambda r: (order[r["status"]], r["avg"] if r["avg"] is not None else 9))  # weakest first
    weakest = [r for r in rows if r["status"] in ("recurring", "weak_once")]
    return {"rows": rows, "weakest": weakest, "strongest": [r for r in rows if r["status"] in ("strength",
                                                                                                "strong_once")],
            "n_calls": len(calls), "n_practices": sum(1 for p in practices if p["status"] == "evaluated")}


# ---------- meeting brief (model, then checked) ----------

def meeting_brief(llm: LLM, customer: dict, meeting: dict | None, calls: list[dict], emails: list[dict],
                  research: dict | None, open_commitments: list[dict], product: dict | None) -> dict:
    t0 = time.monotonic()
    spots = weak_spots(calls)[:4]
    weak = "\n".join(f"{n}. {s['label']}: {s['low'][-1]['why']}"
                     + (f" You said: \"{s['low'][-1]['quote']}\"" if s["low"][-1].get("quote") else "")
                     + f" (low in {len(s['low'])} of {s['scored']} conversations with this customer)"
                     for n, s in enumerate(spots, 1)) or "(none on record)"
    promises = "\n".join(f"- {t['text']}" + (f" (due {t['due']})" if t.get("due") else " (no date given)")
                         for t in open_commitments) or "(none open)"
    facts = ""
    if research:
        rows = [f"- {f['fact']}" for sec in research["facts"].values() for f in sec]
        rows += [f"- The customer said: {x['text']}" for x in research["stated_needs"] + research["objections"]]
        facts = "Verified research and customer statements:\n" + ("\n".join(rows) or "(none)")
    when = (f"Meeting: {meeting['title']} on {meeting['at'][:10]} ({meeting.get('channel', '')}) with "
            f"{', '.join(meeting.get('with', []))}. Agenda: {meeting.get('agenda', 'not given')}."
            if meeting else "Meeting: no meeting is on record. Prepare for the next conversation with this customer.")
    raw = ask_json(llm, prompts.PREP_SYSTEM.format(rules=prompts.RULES),
                   f"Customer: {customer['name']}, {customer.get('role', '')} at {customer.get('company', '')}.\n"
                   f"{when}\n\nYour open promises to this customer:\n{promises}\n\n"
                   f"Your weak spots with this customer:\n{weak}\n\n{facts}\n\n"
                   f"History:\n{history_block(customer, calls, emails, limit=1800)}\n\n{product_block(product)}",
                   max_tokens=3000, temperature=0.3)
    caps = {c["id"]: c for c in (product or {}).get("capabilities", [])}
    out = {"goal": _s(raw.get("goal"), 300), "opening": _s(raw.get("opening"), 400),
           "questions": [_s(x, 240) for x in raw.get("questions", []) if _s(x)][:4]
           if isinstance(raw.get("questions"), list) else [],
           "show": [], "avoid": [], "if_they_say": [], "closing": _s(raw.get("closing"), 400)}
    for it in _list(raw.get("show"), 4):
        cap = caps.get(str(it.get("capability") or "").strip().upper())
        if cap:  # anything that is not in the product profile is left out
            out["show"].append({"cap": cap["id"], "name": cap["name"], "text": cap["text"], "why": _s(it.get("why"), 260)})
    for it in _list(raw.get("avoid"), 4):
        n = it.get("weakness")
        if isinstance(n, (int, float)) and not isinstance(n, bool) and 1 <= int(n) <= len(spots) and _s(it.get("instead")):
            s = spots[int(n) - 1]
            out["avoid"].append({"label": s["label"], "low": len(s["low"]), "scored": s["scored"],
                                 "ev": s["low"][-1], "instead": _s(it.get("instead"), 300)})
    for it in _list(raw.get("if_they_say"), 3):
        if _s(it.get("they_say")) and _s(it.get("you_say")):
            out["if_they_say"].append({"they": _s(it.get("they_say"), 240), "you": _s(it.get("you_say"), 400)})
    if not out["avoid"]:  # the weak spots are facts on record: show them even if the model skipped them
        out["avoid"] = [{"label": s["label"], "low": len(s["low"]), "scored": s["scored"], "ev": s["low"][-1],
                         "instead": s["drill"]} for s in spots[:2]]
    out["elapsed"] = round(time.monotonic() - t0, 1)
    return out


# ---------- follow-up email drafts (model, then checked) ----------

def followup_drafts(llm: LLM, items: list[dict], product: dict | None, meetings: list[dict] | None = None) -> list[dict]:
    """items: [{customer, calls, emails, commitments}]. One model request per customer, side by side, so each draft
    gets the model's full attention and three drafts take about as long as one. Returns the drafts that came back."""
    prices = product_block(product)
    derived = price_figures(product)
    system = prompts.DRAFTS_SYSTEM.format(rules=prompts.RULES)

    def one(it: dict) -> dict | None:
        c = it["customer"]
        promises = "\n".join(f"- {t['text']}" + (f" (promised for {t['due']})" if t.get("due") else "")
                             for t in it["commitments"]) or "- none recorded"
        meet = next((m for m in meetings or [] if cust.key_of(m.get("customer", "")) == c["key"]), None)
        when = f"\nNext meeting with this customer: {cust.nice_date(meet['at'])} ({meet['title']}).\n" if meet else ""
        user = (f"Employee: {it['employee']}\nToday: {cust.nice_date(cust.today().isoformat())}\n\n"
                f"<customer name=\"{c['name']}\">\nOpen commitments by the employee:\n{promises}\n{when}"
                f"{history_block(c, it['calls'][-1:], it['emails'][-2:], limit=1600)}\n</customer>\n\n{prices}")
        try:
            raw = ask_json(llm, system, user, max_tokens=1600, temperature=0.4)
        except LLMError:
            return None  # one customer failing must not lose the others
        d = next(iter(_list(raw.get("drafts"), 2)), None) or {}
        body = _text(d.get("body"), 1800)
        if not body:
            return None
        known = prices + history_block(c, it["calls"], it["emails"], limit=6000)
        body, removed = guard_amounts(body, known, derived)
        return {"customer": c["key"], "name": c["name"], "to": c.get("email", ""),
                "subject": _s(d.get("subject"), 160) or "Follow-up", "body": body,
                "covers": [t["id"] for t in it["commitments"]], "amounts_removed": removed}

    if not items:
        return []
    with ThreadPoolExecutor(max_workers=min(4, len(items))) as pool:
        out = [d for d in pool.map(one, items) if d]
    if not out:
        raise LLMError("The model returned no drafts.")
    return out


def price_figures(product: dict | None) -> set[str]:
    """Totals the price list allows: a price per item, for 1 to 50 items, for one month or a year, with or without a
    percentage discount the price list states. A draft may carry these; any other amount is replaced."""
    text = " ".join((product or {}).get("pricing") or [])
    units = {float(n.replace(",", "")) for n in re.findall(r"[$£€]\s?(\d[\d,]*(?:\.\d+)?)", text)}
    rates = {0.0} | {float(n) / 100 for n in re.findall(r"(\d+(?:\.\d+)?)\s?%", text)}
    out = set()
    for u in units:
        for n in range(1, 51):
            for months in (1, 12):
                for r in rates:
                    v = round(u * n * months * (1 - r), 2)
                    out.add(f"{v:.2f}".rstrip("0").rstrip("."))
    return out


_MONEY = re.compile(r"(?:[$£€]\s?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?(?:dollars|usd|euros|pounds)\b)", re.I)


def guard_amounts(body: str, known: str, derived: set[str] | None = None) -> tuple[str, int]:
    """An email to a customer must not carry arithmetic nobody checked. A money amount stays only when the same
    number appears in the price list or in the customer's own conversations and emails, or is a total the price list
    gives exactly (`derived`, from price_figures); any other amount becomes a placeholder for the employee to fill
    in. Returns (text, how many were replaced)."""
    numbers = {n.replace(",", "").rstrip("0").rstrip(".") if "." in n else n.replace(",", "")
               for n in re.findall(r"\d[\d,]*(?:\.\d+)?", known)} | (derived or set())
    removed = 0

    def check(m):
        nonlocal removed
        n = re.search(r"\d[\d,]*(?:\.\d+)?", m.group(0)).group(0).replace(",", "")
        n = n.rstrip("0").rstrip(".") if "." in n else n
        if n in numbers:
            return m.group(0)
        removed += 1
        return "[amount: calculate and check]"

    return _MONEY.sub(check, body), removed


# ---------- this week ----------

def week_summary(calls: list[dict], trends: list[dict], tasks: list[dict], meetings: list[dict],
                 people: list[dict], now: date | None = None) -> dict:
    """Counted from saved records: this week's conversations, what repeated, what moved, who needs a follow-up."""
    now = now or cust.today()
    start = now - timedelta(days=6)
    recent = [c for c in calls if cust.day_of(c["created_at"]) >= start]
    improved = [(tr["dept"], r) for tr in trends for r in tr["improved"] if tr["latest_at"] >= start]
    declined = [(tr["dept"], r) for tr in trends for r in tr["declined"] if tr["latest_at"] >= start]
    open_tasks = [t for t in tasks if t["status"] != "done"]
    by_customer: dict[str, dict] = {}
    for c in people:
        mine = [t for t in open_tasks if t.get("customer") == c["key"]]
        overdue = [t for t in mine if cust.due_state(t, now)[0] == "overdue"]
        nxt = next((m for m in meetings if m.get("customer") == c["key"]), None)
        if mine or nxt:
            by_customer[c["key"]] = {"customer": c, "open": mine, "overdue": overdue, "meeting": nxt,
                                     "worst": max((cust.due_state(t, now)[1] for t in overdue), default=0)}
    ranked = sorted(by_customer.values(),
                    key=lambda x: (0 if x["meeting"] else 1,
                                   (cust.day_of(x["meeting"]["at"]) - now).days if x["meeting"] else 99,
                                   -len(x["overdue"]), -x["worst"]))
    return {"start": start.isoformat(), "end": now.isoformat(), "calls": recent, "all_calls": len(calls),
            "spots": weak_spots(recent), "spots_all": weak_spots(calls), "improved": improved, "declined": declined,
            "customers": ranked, "meetings": [m for m in meetings if (cust.day_of(m["at"]) - now).days <= 7]}
