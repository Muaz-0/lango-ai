"""Model calls, and the checks applied to every answer before anything is shown or saved.

The model proposes; this module verifies. A quote that is not in the transcript is removed. A score with no evidence
is withheld. A strength or customer statement with no supporting line is dropped."""
from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor

from . import prompts
from .llm import LLM, LLMError, ask_json
from .rubrics import DEPARTMENTS, criteria, criterion, dept_label, resolve_key
from .transcript import find_quote, numbered

PSYCH_RE = re.compile(
    r"\b(nervous\w*|anxious|anxiety|insecur\w*|lacks? (of )?confidence|unconfident|not confident|stressed|"
    r"panick?\w*|lazy|careless|does(n'?t| not) care|arrogan\w*|intimidated|afraid|scared|timid|bored)\b", re.I)


def _s(v, n: int = 700) -> str:
    if not isinstance(v, (str, int, float)) or isinstance(v, bool):
        return ""
    return _cut(re.sub(r"\s+", " ", str(v)).strip(), n)


def _cut(text: str, n: int) -> str:
    """Shortens at the end of a sentence where possible, so nothing stops in the middle of a word."""
    if len(text) <= n:
        return text
    head = text[:n]
    stop = max(head.rfind(". "), head.rfind("? "), head.rfind("! "))
    return head[:stop + 1] if stop > n * 0.5 else head.rsplit(" ", 1)[0] + "…"


def _text(v, n: int = 2500) -> str:
    """Like _s but keeps line breaks (emails)."""
    if not isinstance(v, str):
        return ""
    return re.sub(r"\n{3,}", "\n\n", v.replace("\r", "")).strip()[:n]


def _list(v, n: int = 6) -> list[dict]:
    return [x for x in v if isinstance(x, dict)][:n] if isinstance(v, list) else []


def scrub(text: str, transcript_text: str) -> str:
    """Removes sentences that claim something about a person's state of mind, unless the transcript uses the word."""
    if not text or not PSYCH_RE.search(text):
        return text
    kept = []
    for sent in re.split(r"(?<=[.?!])\s+", text):
        m = PSYCH_RE.search(sent)
        if m and m.group(0).lower() not in transcript_text.lower():
            continue
        kept.append(sent)
    return " ".join(kept).strip()


# ---------- what a practice is allowed to be about ----------
# A practice stays on the skill it targets. The topic text goes into the prompts; the groups choose which of a known
# customer's saved concerns may be used, so a pricing practice cannot wander into integrations or set-up.

_TOPICS = {
    "price": (("price", "value"), "price: the gap to a competitor's price, what the customer gets for the money, "
                                   "and requests for a discount"),
    "discover": (("value", "decision"), "the customer's situation: how they work today, what the problem costs "
                                        "them, and who decides"),
    "fit": (("integration", "technical"), "how the product fits the customer's existing systems and set-up"),
    "close": (("decision", "price"), "agreeing the next step: who decides, what they need to see, and by when"),
    "resolve": (("service",), "getting the customer's problem resolved: who owns it, what happens next, and by when"),
    "care": (("service",), "the customer's reported problem: what happened, how it affects them, and what will be "
                           "done about it"),
}
_TOPIC_OF = {
    ("sales", "pricing"): "price", ("sales", "objections"): "price", ("sales", "value"): "price",
    ("sales", "discovery"): "discover", ("sales", "questions"): "discover", ("sales", "pain_points"): "discover",
    ("sales", "qualification"): "discover", ("sales", "listening"): "discover",
    ("sales", "solution_fit"): "fit", ("sales", "next_steps"): "close",
    ("service", "resolution"): "resolve", ("service", "ownership"): "resolve", ("service", "clarity"): "resolve",
    ("service", "escalation"): "resolve",
}


def topic_for(dept: str, criterion_key: str) -> tuple[tuple[str, ...], str]:
    """(groups of customer concerns that belong to this skill, the topic as words for the prompt)."""
    return _TOPICS[_TOPIC_OF.get((dept, criterion_key), "care" if dept == "service" else "discover")]


# ---------- call analysis ----------

def _call_block(dept: str, employee: str, customer: str, turns: list[dict]) -> str:
    return (f"Department: {dept_label(dept)}\n"
            f"Employee being evaluated: {employee} (lines marked EMPLOYEE)\n"
            f"Customer: {customer} (lines marked CUSTOMER)\n\n"
            f"Rubric criteria (use these keys):\n{prompts.rubric_text(dept)}\n\n"
            f"<transcript>\n{numbered(turns, employee, customer)}\n</transcript>")


def _previous_block(employee: str, previous: list[dict]) -> str:
    if not previous:
        return ""
    blocks = []
    for c in previous[-3:]:
        a = c["analysis"]
        scores = ", ".join(f"{k} {v['score'] if v['score'] is not None else 'not scored'}"
                           for k, v in a["rubric"].items())
        tops = "; ".join(t["title"] for t in a.get("top3", []))
        blocks.append(f'<previous_call id="{c["id"]}" date="{c["created_at"][:10]}" customer="{c["customer"]}">\n'
                      f"Scores: {scores}\nTop coaching priorities then: {tops}\nTranscript:\n"
                      f"{numbered(c['turns'])[:1800]}\n</previous_call>")
    return f"\n\nEarlier calls by {employee}, oldest first:\n" + "\n".join(blocks)


def analyze(llm: LLM, dept: str, employee: str, customer: str, turns: list[dict], previous: list[dict],
            earlier: list[dict] | None = None) -> dict:
    """Scores the call, reviews what happened, writes the coaching and lists the promises made. Four model calls
    run side by side, and every answer is verified before it is used.

    `earlier`: promises the employee already made to this customer, as [{"ref", "text"}], so a promise made again
    in this call is linked to the first one instead of being counted twice."""
    block = _call_block(dept, employee, customer, turns)
    earlier = [e for e in (earlier or []) if e.get("ref") and e.get("text")]
    known = ("\n\nPromises the employee already made to this customer in earlier conversations:\n"
             + "\n".join(f"[{e['ref']}] {e['text']}" for e in earlier)) if earlier else ""
    with ThreadPoolExecutor(max_workers=4) as pool:
        f_score = pool.submit(ask_json, llm, prompts.score_system(dept), block, max_tokens=4000, temperature=0.1)
        f_review = pool.submit(ask_json, llm, prompts.review_system(dept), block, max_tokens=4000, temperature=0.2)
        f_coach = pool.submit(ask_json, llm, prompts.coach_system(dept, bool(previous)),
                              block + _previous_block(employee, previous), max_tokens=4500, temperature=0.3)
        f_commit = pool.submit(ask_json, llm, prompts.COMMITMENTS_SYSTEM.format(rules=prompts.RULES), block + known,
                               max_tokens=2500, temperature=0.1)
        raw_score, raw_coach = f_score.result(), {**f_review.result(), **f_coach.result()}
        try:
            raw_commit = f_commit.result()
        except LLMError:  # commitments are an extra: a failure here must not lose the analysis
            raw_commit = None
    rubric = clean_rubric(dept, raw_score.get("rubric"), turns)
    out = clean_coaching(dept, raw_coach, turns, rubric, previous)
    out["rubric"] = rubric
    out["commitments"], out["unanswered"] = clean_commitments(raw_commit or {}, turns, {e["ref"] for e in earlier})
    out["commitments_checked"] = raw_commit is not None
    scored = [v["score"] for v in rubric.values() if v["score"] is not None]
    out["scored"] = len(scored)
    out["avg"] = round(sum(scored) / len(scored), 1) if scored else None
    return out


# An offer or concession is something said in the conversation, not work to deliver afterwards.
_OFFER = re.compile(r"^(?:offer|give|apply|extend|honou?r)\b.{0,60}\b(?:discount|percent|% off|price cut|rebate)\b", re.I)


def clean_commitments(raw: dict, turns: list[dict], refs: set[str] | None = None) -> tuple[list[dict], list[dict]]:
    """Promises and unanswered questions, each kept only with the transcript line that shows it. `refs` are the
    ids of earlier promises; a promise linked to one of them keeps that link as "restates"."""
    commitments, unanswered, by_line = [], [], {}
    refs = refs or set()
    for it in _list(raw.get("commitments"), 7):
        who = it.get("who") if it.get("who") in ("employee", "customer") else None
        ev = find_quote(it.get("quote"), turns, who)
        what = _s(it.get("what"), 200)
        if not (who and what and ev and ev["role"] == who):
            continue
        if re.search(r"\blet me\b.{0,40}\b(now|right away)\b", ev["quote"], re.I):
            continue  # something done during the conversation is not a promise for afterwards
        if who == "employee" and _OFFER.search(what):
            continue
        same = by_line.get(ev["line"])
        if same:  # two items from one spoken sentence are one promise
            same["what"] = _s(f"{same['what'].rstrip('.')}; {what[0].lower()}{what[1:]}", 240)
            same["due"] = same["due"] or _s(it.get("due"), 60)
            if len(ev["quote"]) > len(same["ev"]["quote"]):
                same["ev"] = ev
            continue
        again = _s(it.get("restates"), 40).strip("[] ")
        by_line[ev["line"]] = {"who": who, "what": what, "due": _s(it.get("due"), 60), "ev": ev,
                               **({"restates": again} if who == "employee" and again in refs else {})}
        commitments.append(by_line[ev["line"]])
    for it in _list(raw.get("unanswered"), 6):
        ev = find_quote(it.get("quote"), turns, "customer")
        if ev and ev["role"] == "customer":
            reply = find_quote(it.get("reply_quote"), turns, "employee")
            unanswered.append({"topic": _s(it.get("topic"), 160), "ev": ev,
                               "reply": reply if reply and reply["role"] == "employee" else None})
    return commitments[:5], unanswered[:4]


def clean_rubric(dept: str, raw, turns: list[dict]) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    by_key = {resolve_key(dept, k): v for k, v in raw.items() if isinstance(v, dict)}
    full = " ".join(t["text"] for t in turns)
    out = {}
    for c in criteria(dept):
        r = by_key.get(c.key) or {}
        score = r.get("score")
        score = int(score) if isinstance(score, (int, float)) and not isinstance(score, bool) and 1 <= score <= 5 \
            else None
        ev = find_quote(r.get("quote"), turns)
        absence = scrub(_s(r.get("absence"), 240), full)
        missing = _s(r.get("missing"), 240)
        if score is not None and not ev and not absence:
            score, missing = None, "The model gave a score without transcript evidence, so the score was withheld."
        if score is None and not missing:
            missing = "Not enough evidence in this transcript."
        why = scrub(_s(r.get("why"), 400), full)
        if not why and score is not None:
            why = absence or "No explanation was returned for this score."
        out[c.key] = {"score": score, "why": why, "ev": ev,
                      "absence": absence if not ev else "", "missing": missing if score is None else ""}
    return out


def _points(items, turns, role, full, *, require_quote=True, n=5) -> list[dict]:
    out = []
    for it in _list(items, n + 3):
        point = scrub(_s(it.get("point"), 300), full)
        ev = find_quote(it.get("quote"), turns, role)
        if not point or (require_quote and not ev):
            continue
        out.append({"point": point, "ev": ev})
    return out[:n]


def clean_coaching(dept: str, raw: dict, turns: list[dict], rubric: dict, previous: list[dict]) -> dict:
    full = " ".join(t["text"] for t in turns)
    cust = raw.get("customer") if isinstance(raw.get("customer"), dict) else {}
    out = {
        "summary": scrub(_s(raw.get("summary"), 700), full),
        "customer": {k: _points(cust.get(k), turns, "customer", full, n=4)
                     for k in ("needs", "problems", "expectations", "objections")},
        "strengths": _points(raw.get("strengths"), turns, "employee", full, n=4),
    }
    # Outcome: "resolved" needs a line that says so.
    oc = raw.get("outcome") if isinstance(raw.get("outcome"), dict) else {}
    status = oc.get("status") if oc.get("status") in ("confirmed_resolved", "not_resolved", "not_confirmed") \
        else "not_confirmed"
    oc_ev = find_quote(oc.get("quote"), turns)
    if status == "confirmed_resolved" and not oc_ev:
        status = "not_confirmed"
    out["outcome"] = {"status": status, "note": scrub(_s(oc.get("note"), 300), full), "ev": oc_ev}

    weaknesses = []
    for it in _list(raw.get("weaknesses"), 8):
        point = scrub(_s(it.get("point"), 300), full)
        key = resolve_key(dept, it.get("criterion"))
        ev = find_quote(it.get("quote"), turns, "employee")
        if point and (ev or key):
            weaknesses.append({"point": point, "ev": ev, "criterion": key})
    out["weaknesses"] = weaknesses[:5]
    # The same line cannot be both a strength and a weakness: the weakness wins.
    weak_lines = {w["ev"]["line"] for w in out["weaknesses"] if w["ev"]}
    out["strengths"] = [x for x in out["strengths"] if x["ev"]["line"] not in weak_lines]

    missed = []
    for it in _list(raw.get("missed"), 8):
        ev = find_quote(it.get("customer_said"), turns, "customer")
        what, ask = scrub(_s(it.get("missed"), 300), full), _s(it.get("ask_instead"), 300)
        if ev and what:
            missed.append({"ev": ev, "missed": what, "ask": ask})
    out["missed"] = missed[:5]

    ineffective = []
    for it in _list(raw.get("ineffective"), 8):
        ev = find_quote(it.get("employee_said"), turns, "employee")
        if ev and ev["role"] == "employee":
            ineffective.append({"ev": ev, "why": scrub(_s(it.get("why"), 300), full),
                                "better": _s(it.get("better"), 400)})
    out["ineffective"] = ineffective[:5]

    recs = raw.get("recommendations") if isinstance(raw.get("recommendations"), dict) else {}
    out["recommendations"] = {k: scrub(_s(recs.get(k), 500), full) for k, _ in DEPARTMENTS[dept]["areas"]
                              if _s(recs.get(k))}

    top3, seen = [], set()
    for it in _list(raw.get("top3"), 5):
        key = resolve_key(dept, it.get("criterion"))
        if not key or key in seen:
            continue
        seen.add(key)
        c = criterion(dept, key)
        top3.append({"criterion": key, "title": _s(it.get("title"), 120) or c.label,
                     "why": scrub(_s(it.get("why"), 400), full) or rubric[key]["why"],
                     "ev": find_quote(it.get("quote"), turns) or rubric[key]["ev"],
                     "drill": _s(it.get("drill"), 600) or c.drill})
    # Fewer than three from the model: fill from the lowest rubric scores.
    for c in sorted(criteria(dept), key=lambda c: (rubric[c.key]["score"] is None, rubric[c.key]["score"] or 9)):
        if len(top3) >= 3:
            break
        r = rubric[c.key]
        if c.key in seen or r["score"] is None or r["score"] > 3:
            continue
        seen.add(c.key)
        top3.append({"criterion": c.key, "title": c.label, "why": r["why"], "ev": r["ev"], "drill": c.drill})
    out["top3"] = top3[:3]

    out["ideal"] = _s(raw.get("ideal_response"), 700)
    email = raw.get("email") if isinstance(raw.get("email"), dict) else {}
    out["email"] = {"subject": _s(email.get("subject"), 160), "body": _text(email.get("body"))}
    na = raw.get("next_action") if isinstance(raw.get("next_action"), dict) else {}
    out["next_action"] = {"task": _s(na.get("task"), 300), "when": _s(na.get("when"), 80)}

    out["vs_previous"] = None
    if previous:
        vp = raw.get("vs_previous") if isinstance(raw.get("vs_previous"), dict) else {}
        by_id = {c["id"]: c for c in previous}

        def before(quote, call_id):
            calls = [by_id[call_id]] if call_id in by_id else list(reversed(previous))
            for c in calls:
                ev = find_quote(quote, c["turns"])
                if ev:
                    return {**ev, "call": c["id"]}
            return None

        def items(name, with_before=False):
            res = []
            for it in _list(vp.get(name), 6):
                key = resolve_key(dept, it.get("criterion"))
                note = scrub(_s(it.get("note"), 300), full)
                if not key or not note:
                    continue
                row = {"criterion": key, "note": note, "ev_now": find_quote(it.get("quote_now"), turns)}
                if with_before:
                    row["ev_before"] = before(it.get("quote_before"), _s(it.get("previous_call"), 20))
                res.append(row)
            return res

        out["vs_previous"] = {"recurring": items("recurring", True), "new": items("new"),
                              "improved": items("improved"),
                              "coaching_update": scrub(_s(vp.get("coaching_update"), 600), full)}
    return out


# ---------- practice ----------

def difficulty_for(focus_score, last_practice_score) -> int:
    level = 1 if (focus_score or 1) <= 2 else 2 if focus_score == 3 else 3
    if last_practice_score is not None:
        level += 1 if last_practice_score >= 4 else 0
    return max(1, min(3, level))


def persona_scenario(customer: dict, call: dict, focus: dict, meeting: dict | None) -> dict:
    """A practice with a customer whose saved profile already says how they behave and what concerns them (the demo
    customers). Built without the model, and only from the concerns that belong to the skill being practised."""
    persona = customer["persona"]
    groups, themes = topic_for(call["department"], focus["criterion"])
    facts = [text for g, text in persona["facts"] if g in groups] or [text for _, text in persona["facts"]]
    objections = [text for g, text in persona["objections"] if g in groups] or \
        [text for _, text in persona["objections"]]
    opening = persona["openings"].get(groups[0]) or persona["openings"]["default"]
    first = customer["name"].split()[0]
    occasion = (f"your {meeting['title'].lower()} with {customer['name']}" if meeting
                else f"your next conversation with {customer['name']}")
    c = criterion(call["department"], focus["criterion"])
    return {
        "title": f"{focus['label']} with {customer['name']}", "customer_name": customer["name"],
        "customer_role": customer.get("role") or "customer", "company": customer.get("company") or "their company",
        "situation": f"This rehearses {occasion}. {customer.get('summary', '')}".strip(),
        "hidden_facts": facts[:6], "objections": objections[:3], "behavior": persona["behavior"],
        "opening_line": opening, "themes": themes, "real_customer": True,
        "success_criteria": [f"Deal with {first}'s concern before offering anything: {c.high}",
                             f"Use what {first} has already told you in earlier conversations.",
                             "End with a specific next step: who does what, and by when."],
    }


def build_scenario(llm: LLM, call: dict, focus: dict, difficulty: int, earlier_titles: list[str],
                   customer: dict | None = None, history: str = "") -> dict:
    """Designs the practice customer with the model. With `customer`, it rehearses that real customer from their
    saved history instead of inventing a new one."""
    dept = call["department"]
    _, themes = topic_for(dept, focus["criterion"])
    real = ""
    if customer:
        real = (prompts.REAL_CUSTOMER_RULE + f"  Customer: {customer['name']}"
                + (f", {customer['role']}" if customer.get("role") else "")
                + (f" at {customer['company']}" if customer.get("company") else "") + ".\n"
                + (f"  Customer history:\n{history[:3000]}\n" if history else ""))
    user = (f"Employee: {call['employee']}\nTarget skill: {focus['label']} ({focus['criterion']})\n"
            f"What went wrong in the real call: {focus['why']}\n"
            + (f"What the employee said: \"{focus['quote']}\"\n" if focus.get("quote") else "")
            + f"Real call summary: {call['analysis']['summary']}\n\n"
            f"<real_call>\n{numbered(call['turns'])}\n</real_call>\n"
            + (f"\nEarlier practice scenarios, do not repeat them: {'; '.join(earlier_titles)}\n"
               if earlier_titles else ""))
    raw = ask_json(llm, prompts.SCENARIO_SYSTEM.format(dept=dept_label(dept), rules=prompts.RULES,
                                                       difficulty=difficulty, themes=themes, real_customer=real),
                   user, max_tokens=2500, temperature=0.7)
    name = _s(raw.get("customer_name"), 60) or "Sam Rivera"
    if customer:
        name = customer["name"]
    elif name.lower() == call["customer"].lower():
        name = "Sam Rivera"
    sc = {
        "title": _s(raw.get("title"), 120) or f"{focus['label']} practice",
        "customer_name": name,
        "customer_role": _s(raw.get("customer_role"), 100) or "customer",
        "company": _s(raw.get("company"), 100) or "a mid-sized company",
        "situation": _s(raw.get("situation"), 500),
        "hidden_facts": [_s(x, 240) for x in (raw.get("hidden_facts") or []) if _s(x)][:6],
        "objections": [_s(x, 240) for x in (raw.get("objections") or []) if _s(x)][:3],
        "behavior": _s(raw.get("behavior"), 500),
        "opening_line": _s(raw.get("opening_line"), 400),
        "success_criteria": [_s(x, 200) for x in (raw.get("success_criteria") or []) if _s(x)][:3],
        "themes": themes, "real_customer": bool(customer),
    }
    if customer:
        sc["customer_role"] = customer.get("role") or sc["customer_role"]
        sc["company"] = customer.get("company") or sc["company"]
    if not sc["opening_line"] or not sc["situation"]:
        raise LLMError("The model did not return a usable practice scenario. Please try again.")
    return sc


def _customer_system(practice: dict) -> str:
    sc, focus = practice["scenario"], practice["focus"]
    return prompts.CUSTOMER_SYSTEM.format(
        name=sc["customer_name"], role=sc["customer_role"], company=sc["company"],
        call_type=DEPARTMENTS[practice["department"]]["call_type"], situation=sc["situation"],
        hidden="\n".join(f"- {x}" for x in sc["hidden_facts"]) or "- (nothing further)",
        objections="\n".join(f"- {x}" for x in sc["objections"]) or "- (none)",
        behavior=sc["behavior"] or "Polite and businesslike.",
        themes=sc.get("themes") or topic_for(practice["department"], focus["criterion"])[1],
        weakness=f"{focus['label']}: {focus['why']}")


def customer_reply(llm: LLM, practice: dict) -> str:
    messages = [{"role": "user", "content": "(The call connects.)"}]
    for t in practice["turns"]:
        messages.append({"role": "assistant" if t["role"] == "customer" else "user", "content": t["text"]})
    reply = llm.complete(_customer_system(practice), messages, max_tokens=900, temperature=0.7)
    reply = re.sub(r"^\s*(\*\*)?[A-Za-z .'-]{1,40}(\*\*)?:\s*", "", reply.strip()) if re.match(
        r"^\s*(\*\*)?(customer|" + re.escape(practice["scenario"]["customer_name"]) + r")\b[^:]{0,20}:",
        reply.strip(), re.I) else reply.strip()
    reply = re.sub(r"\s+", " ", reply).strip().strip('"')
    if not reply:
        raise LLMError("The model returned an empty reply.")
    return reply[:900]


def practice_hint(llm: LLM, practice: dict) -> str:
    sc, focus = practice["scenario"], practice["focus"]
    convo = "\n".join(f"{t['role'].upper()}: {t['text']}" for t in practice["turns"][-8:])
    user = (f"Target skill: {focus['label']}. What went wrong in the real call: {focus['why']}\n"
            f"What good looks like here: {'; '.join(sc['success_criteria'])}\n\nConversation so far:\n{convo}")
    hint = _s(llm.complete(prompts.HINT_SYSTEM, [{"role": "user", "content": user}], max_tokens=700,
                           temperature=0.4), 300)
    return hint.strip('"')


def evaluate_practice(llm: LLM, call: dict, practice: dict) -> dict:
    dept, focus, sc = practice["department"], practice["focus"], practice["scenario"]
    p_turns = [{"role": t["role"], "text": t["text"]} for t in practice["turns"]]
    emp_turns = [t for t in p_turns if t["role"] == "employee"]
    lines = "\n".join(f"P{n} {t['role'].upper()}: {t['text']}" for n, t in enumerate(p_turns, 1))
    user = (f"Employee: {practice['employee']}\nTarget skill: {focus['label']} ({focus['criterion']})\n"
            f"Score for this skill in the original call: {focus.get('score') or 'not scored'} of 5\n"
            f"What went wrong in the original call: {focus['why']}\n"
            + (f"Original quote: \"{focus['quote']}\"\n" if focus.get("quote") else "")
            + f"\nWhat the practice asked for:\n" + "\n".join(f"- {x}" for x in sc["success_criteria"])
            + f"\nHints the employee asked for: {len(practice.get('hints', []))}\n\n"
            f"<original_call>\n{numbered(call['turns'])}\n</original_call>\n\n"
            f"<practice_conversation>\n{lines}\n</practice_conversation>")
    raw = ask_json(llm, prompts.EVALUATE_SYSTEM.format(dept=dept_label(dept), rules=prompts.RULES), user,
                   max_tokens=4000, temperature=0.2)
    full = " ".join(t["text"] for t in p_turns)

    def pq(q):
        ev = find_quote(q, p_turns, "employee")
        return ev if ev and ev["role"] == "employee" else None

    score = raw.get("focus_score")
    score = int(score) if isinstance(score, (int, float)) and not isinstance(score, bool) and 1 <= score <= 5 else None
    note = ""
    if len(emp_turns) < 2:
        score, note = None, "The practice had fewer than two employee replies, so no score is given."
    out = {"focus_score": score, "focus_why": scrub(_s(raw.get("focus_why"), 700), full),
           "focus_ev": pq(raw.get("focus_quote")), "note": note, "improved": [], "still_weak": [],
           "repeated_mistake": [], "criteria_met": []}
    for it in _list(raw.get("improved"), 5):
        point, ev = scrub(_s(it.get("point"), 300), full), pq(it.get("practice_quote"))
        if point and ev:
            out["improved"].append({"point": point, "ev": ev, "original": find_quote(it.get("original_quote"),
                                                                                    call["turns"])})
    for it in _list(raw.get("still_weak"), 5):
        point = scrub(_s(it.get("point"), 300), full)
        if point:
            out["still_weak"].append({"point": point, "ev": pq(it.get("practice_quote")),
                                      "try": _s(it.get("try_instead"), 400)})
    for it in _list(raw.get("repeated_mistake"), 4):
        ev = pq(it.get("practice_quote"))
        if ev:
            out["repeated_mistake"].append({"ev": ev, "note": scrub(_s(it.get("note"), 300), full)})
    for it in _list(raw.get("criteria_met"), 3):
        text = _s(it.get("criterion"), 200)
        if not text:
            continue
        ev = pq(it.get("practice_quote"))
        met = bool(it.get("met")) and ev is not None
        out["criteria_met"].append({"criterion": text, "met": met, "ev": ev})
    out["vs_original"] = scrub(_s(raw.get("vs_original"), 700), full)
    ne = raw.get("next_exercise") if isinstance(raw.get("next_exercise"), dict) else {}
    c = criterion(dept, focus["criterion"])
    out["next_exercise"] = {"title": _s(ne.get("title"), 120) or f"{focus['label']} drill",
                            "instructions": _s(ne.get("instructions"), 800) or (c.drill if c else "")}
    return out
