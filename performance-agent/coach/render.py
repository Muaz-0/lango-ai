"""Turns saved records into the Markdown the user reads. No model calls here."""
from __future__ import annotations

from .rubrics import DEPARTMENTS, criteria, criterion, dept_label
from .trends import LOW, caveat

ROLE = {"employee": "Employee", "customer": "Customer", "other": "Other speaker", "unknown": "Speaker"}

HELP = """## Lango AI · Customer Performance & Coaching Agent

I analyse customer call transcripts for **Sales** and **Customer Service** teams, coach the employee from the evidence, and let them practise the exact skill they missed.

**Analyse a call.** Send the department, the names and the transcript in one message:

```
analyze sales
Employee: Alex Chen
Customer: Jordan Lee
Transcript:
Customer: ...
Employee: ...
```

Use `analyze service` for a Customer Service call. Each department has its own 10-point rubric (`rubric sales`, `rubric service`).

**After an analysis**
- `practice` rehearses the top coaching priority with a simulated customer (`practice 2` for the second priority). During practice: `hint`, `end`.
- `history` lists saved calls, `call C-XXXX` opens one, `employee Alex Chen` shows one person's development.
- `tasks` lists follow-up tasks, `done T-XXXX` completes one.
- `manager` shows team performance and coaching priorities.

**What I do not do.** I read text transcripts only: no audio, no live calls, no voice or emotion analysis. I draft emails but cannot send them. I have no access to your CRM, inbox or calendar. Records stay inside your own workspace. Use fictional or permitted data only."""


def when(iso: str) -> str:
    return iso[:16].replace("T", " ") + " UTC"


def cell(s) -> str:
    return str(s or "").replace("|", "/").replace("\n", " ").strip()


def dot(s: str) -> str:
    """Ends a phrase with a full stop when it has no closing punctuation."""
    s = s.strip()
    return s if not s or s.rstrip("'\"’”)")[-1:] in ".!?:" else s + "."


def plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def q(ev: dict | None, with_call: bool = False, practice: bool = False) -> str:
    if not ev:
        return ""
    if practice:
        return f"“{ev['quote']}” (practice line {ev['line']})"
    src = f"{ROLE.get(ev['role'], 'Speaker')}, line {ev['line']}" + (f", at {ev['ts']}" if ev.get("ts") else "")
    if with_call and ev.get("call"):
        src = f"{ev['call']}, {src}"
    return f"“{ev['quote']}” ({src})"


def bare(s: str) -> str:
    return s.strip('“”"')


def sc(score) -> str:
    return f"{score}/5" if score is not None else "Not scored"


def _quoted(text: str) -> str:
    return "\n".join("> " + line if line.strip() else ">" for line in text.split("\n"))


# ---------- call analysis ----------

def outcome_line(call: dict) -> str:
    oc = call["analysis"]["outcome"]
    thing = "the issue was resolved" if call["department"] == "service" else "a deal or next step was agreed"
    if oc["status"] == "confirmed_resolved":
        text = f"Confirmed in the transcript: {q(oc['ev'])}."
    elif oc["status"] == "not_resolved":
        text = "Still open at the end of the transcript." + (f" {q(oc['ev'])}." if oc["ev"] else "")
    else:
        text = f"Not confirmed. The transcript does not show that {thing}."
    return f"**Outcome:** {text} {oc['note']}".strip()


def measures_line(m: dict) -> str:
    return (f"Counted from the text: the employee asked {m['employee_questions']} "
            f"question{'s' if m['employee_questions'] != 1 else ''} in {m['employee_turns']} turns "
            f"({m['employee_open_questions']} open); the customer asked {m['customer_questions']}; the employee "
            f"spoke {m['employee_word_share']}% of the words; {m['acknowledgement_phrases']} acknowledgement or "
            f"apology phrases; {plural(m['ownership_phrases'], 'use')} of \"I will\", \"I'll\" or \"let me\".")


def rubric_table(call: dict) -> str:
    a, dept = call["analysis"], call["department"]
    rows = ["| # | Criterion | Score | Why (interpretation) | Evidence (from the transcript) |", "|---|---|---|---|---|"]
    for n, c in enumerate(criteria(dept), 1):
        r = a["rubric"][c.key]
        if r["score"] is None:
            evidence = f"Insufficient evidence. {r['missing']}"
        else:
            evidence = q(r["ev"]) or f"Nothing to quote: {r['absence']}"
        rows.append(f"| {n} | {c.label} | **{sc(r['score'])}** | {cell(r['why']) or '—'} | {cell(evidence)} |")
    avg = f"**Average of scored criteria: {a['avg']}/5**" if a["avg"] is not None else "**No criterion could be scored.**"
    return "\n".join(rows) + f"\n\n{avg} ({a['scored']} of {len(criteria(dept))} scored)"


def analysis_part(call: dict, call_no: int, saved_view: bool = False) -> str:
    a, dept = call["analysis"], call["department"]
    head = f"## Call {call['id']} · {dept_label(dept)} · {call['employee']} with {call['customer']}"
    meta = f"Saved {when(call['created_at'])} · analysed in {call.get('elapsed', 0):.1f} s · call {call_no} on record " \
           f"for {call['employee']} in {dept_label(dept)}"
    out = [head, meta]
    if saved_view:
        out.append("*Saved record. Nothing was re-analysed to show this.*")
    for flag in call.get("flags", []):
        out.append(f"> ⚠️ {flag}")
    out += ["", "**Summary** (facts from the transcript)", a["summary"] or "No summary was returned.", "",
            outcome_line(call), "", "### What the customer said"]
    labels = (("needs", "Need"), ("problems", "Problem"), ("expectations", "Expectation"), ("objections", "Objection"))
    any_item = False
    for key, label in labels:
        for it in a["customer"][key]:
            any_item = True
            out.append(f"- **{label}:** {dot(it['point'])} {q(it['ev'])}")
    if not any_item:
        out.append("- No customer statement could be checked against the transcript.")
    out += ["", f"### {dept_label(dept)} rubric",
            "Scores run from 1 to 5 and need transcript evidence. A criterion is left unscored when the transcript "
            "does not show enough.", "", rubric_table(call), "", measures_line(call["measures"])]
    return "\n".join(out)


def comparison(call: dict, trend: dict) -> str:
    """Recurring, new and improved points for this call against the employee's earlier calls."""
    vp = call["analysis"].get("vs_previous") or {}
    notes = {name: {it["criterion"]: it for it in vp.get(name, [])} for name in ("recurring", "new", "improved")}
    n = trend["n"]
    out = [f"### Compared with earlier calls · {n} calls on record for {call['employee']}", f"*{trend['caveat']}*", ""]

    def line(row, kind):
        scored = row["scored"]
        base = f"- **{row['label']}:** {sc(row['now'])} in this call"
        if kind == "recurring":
            base += (f" ({sc(row['before'])} in the call before); low (2 or under) in {len(row['low_in'])} of "
                     f"{scored} scored calls ({', '.join(row['low_in'])})")
        elif kind in ("improved", "declined"):
            base += f", {sc(row['before'])} in the call before" + (" (still low)" if row["now"] <= LOW else "")
        else:
            base += "; not low in the earlier calls"
        it = notes.get("recurring" if kind == "recurring" else "new" if kind == "new" else "improved", {}).get(
            row["key"])
        if it:
            base += f". {dot(it['note'])}"
            if it.get("ev_now"):
                base += f" Now: {q(it['ev_now'])}."
            if it.get("ev_before"):
                base += f" Before: {q(it['ev_before'], with_call=True)}."
        return base

    out.append("**Recurring weaknesses** (low in this call and in an earlier one)")
    out += [line(r, "recurring") for r in trend["recurring"]] or ["- None."]
    out += ["", "**New in this call** (low now, not low before)"]
    out += [line(r, "new") for r in trend["new_low"]] or ["- None."]
    out += ["", "**Improved since the call before**"]
    out += [line(r, "improved") for r in trend["improved"]] or ["- None."]
    if trend["declined"]:
        out += ["", "**Lower than the call before**"] + [line(r, "declined") for r in trend["declined"]]
    if vp.get("coaching_update"):
        out += ["", f"**How the coaching changes:** {vp['coaching_update']}"]
    return "\n".join(out)


def coaching_part(call: dict, trend: dict | None) -> str:
    a, dept = call["analysis"], call["department"]
    out = [f"## Coaching for {call['employee']} · call {call['id']}",
           "*Quotes are taken from the transcript. The explanations and advice are the coach's interpretation.*",
           "", "### What worked"]
    out += [f"- {dot(it['point'])} {q(it['ev'])}" for it in a["strengths"]] or \
           ["- No strength could be tied to a transcript line in this call."]
    out += ["", "### What did not work"]
    for it in a["weaknesses"]:
        c = criterion(dept, it["criterion"]) if it["criterion"] else None
        out.append(f"- {dot(it['point'])} {q(it['ev'])}" + (f" · *{c.label}*" if c else ""))
    if not a["weaknesses"]:
        out.append("- Nothing was returned that could be checked against the transcript.")
    title = "Missed discovery questions and opportunities" if dept == "sales" else "Missed questions and opportunities"
    out += ["", f"### {title}"]
    for it in a["missed"]:
        out.append(f"- When the customer said {q(it['ev'])}: {dot(it['missed'])}"
                   + (f" **Ask instead:** “{bare(it['ask'])}”" if it["ask"] else ""))
    if not a["missed"]:
        out.append("- None that could be tied to a customer line.")
    out += ["", "### Responses to rework"]
    for it in a["ineffective"]:
        out.append(f"- **Said:** {q(it['ev'])}. **Why it did not work:** {dot(it['why'])} "
                   + (f"**Try:** “{bare(it['better'])}”" if it["better"] else ""))
    if not a["ineffective"]:
        out.append("- None that could be tied to an employee line.")
    if a["recommendations"]:
        out += ["", "### Recommendations"]
        for key, label in DEPARTMENTS[dept]["areas"]:
            if a["recommendations"].get(key):
                out.append(f"- **{label}:** {a['recommendations'][key]}")
    if a["ideal"]:
        out += ["", "### What a strong reply would sound like", _quoted(a["ideal"])]
    out += ["", "### Top 3 coaching priorities"]
    for n, t in enumerate(a["top3"], 1):
        c = criterion(dept, t["criterion"])
        score = a["rubric"][t["criterion"]]["score"]
        out.append(f"{n}. **{t['title']}** ({c.label}, {sc(score)}). {dot(t['why'])}"
                   + (f" Evidence: {q(t['ev'])}." if t["ev"] else "") + f" **Drill:** {t['drill']}")
    if not a["top3"]:
        out.append("No coaching priority could be supported by this transcript.")
    if trend and trend["n"] > 1:
        out += ["", comparison(call, trend)]
    return "\n".join(out)


def followup_part(call: dict, tasks: list[dict], practices: list[dict], hints: bool = True) -> str:
    a = call["analysis"]
    out = [f"## Follow-up for call {call['id']}", "### Email draft (not sent)"]
    if a["email"]["body"]:
        out += [f"**Subject:** {a['email']['subject'] or '(no subject)'}", "", _quoted(a["email"]["body"]), "",
                "*This is a draft for the employee to edit. Nothing has been sent: I cannot send email.*"]
    else:
        out.append("No email draft was returned for this call.")
    out += ["", "### Follow-up tasks (saved)"]
    out += [task_line(t) for t in tasks] or ["- No follow-up task was saved for this call."]
    if practices:
        out += ["", "### Practice linked to this call"] + [practice_line(p) for p in practices]
    if hints and a["top3"]:
        out += ["", "---", f"**Next:** reply `practice` to rehearse priority 1 ({a['top3'][0]['title']}) with a "
                "simulated customer, `history` for saved calls, or `manager` for the team view."]
    return "\n".join(out)


def transcript_block(call: dict) -> str:
    lines = [f"> **L{n} {ROLE.get(t['role'], 'Speaker')}" + (f" ({t['ts']})" if t.get("ts") else "")
             + f":** {t['text']}" for n, t in enumerate(call["turns"], 1)]
    return "### Transcript as submitted\n" + "\n".join(lines)


# ---------- tasks, practices ----------

def task_line(t: dict) -> str:
    box = "☑" if t["status"] == "done" else "☐"
    extra = f" · suggested: {t['when']}" if t.get("when") else ""
    link = f" · call {t['call_id']}" if t.get("call_id") else ""
    who = f" · {t['employee']}" if t.get("employee") else ""
    state = f"done {when(t['updated_at'])}" if t["status"] == "done" else "open"
    return f"- {box} **{t['id']}** ({t.get('kind', 'follow-up')}, {state}): {t['text']}{extra}{who}{link}"


def tasks_view(tasks: list[dict]) -> str:
    open_t = [t for t in tasks if t["status"] != "done"]
    done_t = [t for t in tasks if t["status"] == "done"]
    out = [f"## Follow-up tasks · {len(open_t)} open, {len(done_t)} done",
           "*Tasks are reminders for people. I do not carry them out: no email is sent and no customer is contacted.*",
           ""]
    out += [task_line(t) for t in open_t] or ["- No open tasks."]
    if done_t:
        out += ["", "**Done**"] + [task_line(t) for t in done_t]
    out += ["", "Mark one complete with `done T-XXXX`, or reopen it with `reopen T-XXXX`."]
    return "\n".join(out)


def practice_result(p: dict) -> str:
    if p["status"] == "active":
        return "in progress"
    if p["status"] == "abandoned":
        return "left without feedback"
    ev = p.get("evaluation") or {}
    before = sc(p["focus"].get("score"))
    return f"{before} in the call → {sc(ev.get('focus_score'))} in practice"


def practice_line(p: dict) -> str:
    return (f"- **{p['id']}** · {when(p['started_at'])} · {p['employee']} · {p['focus']['label']} · "
            f"{practice_result(p)} · based on call {p['call_id']}")


def practice_brief(p: dict, call: dict) -> str:
    sc_, focus = p["scenario"], p["focus"]
    said = ""
    if focus.get("quote"):
        said = " In that call you said " + q({"quote": focus["quote"], "line": focus.get("line", 0),
                                              "role": "employee"}) + "."
    return "\n".join([
        f"## Practice {p['id']} · {focus['label']}",
        f"Based on call {call['id']} with {call['customer']} · attempt {p['attempt']} · difficulty {p['difficulty']} of 3",
        "",
        f"**Why this practice:** {focus['why']}{said}",
        "",
        f"**The situation:** you are {p['employee']}. You are speaking with **{sc_['customer_name']}**"
        + ("" if sc_["customer_name"].split()[0].lower() in sc_["situation"].lower()
           else f", {sc_['customer_role']} at {sc_['company']}") + f". {sc_['situation']}",
        "",
        "**How it works:** I play the customer and stay in character. There is no feedback, score or correction "
        "during the conversation. Answer out loud if you can: tap the microphone and say what you would say on the "
        "call. Typing works too. Reply `hint` if you are stuck, and `end` when you are finished to get your feedback.",
    ])


def practice_record(p: dict, call: dict) -> str:
    """A saved practice: what it targeted, the whole conversation, and the feedback."""
    sc_, focus = p["scenario"], p["focus"]
    out = [f"## Practice {p['id']} · {focus['label']} · {p['employee']}",
           f"Started {when(p['started_at'])} · based on call {call['id']} with {call['customer']} · attempt "
           f"{p['attempt']} · difficulty {p['difficulty']} of 3 · {practice_result(p)}",
           "*Saved record. Nothing was re-analysed to show this.*", "",
           f"**Why this practice:** {focus['why']}", "",
           f"**Simulated customer:** {sc_['customer_name']}, {sc_['customer_role']} at {sc_['company']}. "
           f"{sc_['situation']}", "", "### Practice conversation"]
    for n, t in enumerate(p["turns"], 1):
        who = sc_["customer_name"] if t["role"] == "customer" else p["employee"]
        out.append(f"> **{n}. {who}:** {t['text']}")
    if p.get("hints"):
        out += ["", "### Hints asked for"] + [f"- {h}" for h in p["hints"]]
    if p["status"] == "evaluated":
        out += ["", practice_feedback(p, call, None, footer=False)]
    return "\n".join(out)


def practice_feedback(p: dict, call: dict, task: dict | None, footer: bool = True) -> str:
    ev, focus = p["evaluation"], p["focus"]
    emp_turns = sum(1 for t in p["turns"] if t["role"] == "employee")
    out = [f"## Practice feedback · {p['id']} · {focus['label']}",
           f"For {p['employee']} · based on call {call['id']} · {plural(emp_turns, 'reply').replace('replys', 'replies')} · "
           f"{plural(len(p.get('hints', [])), 'hint')} used · evaluated in {p.get('elapsed', 0):.1f} s",
           "*Quotes below are your own words from this practice. A simulated customer is not a real customer.*", "",
           f"**{focus['label']}: {sc(focus.get('score'))} in the original call → {sc(ev['focus_score'])} in this "
           f"practice**"]
    if ev["note"]:
        out.append(ev["note"])
    if ev["focus_why"]:
        out.append(dot(ev["focus_why"]) + (f" {q(ev['focus_ev'], practice=True)}" if ev["focus_ev"] else ""))
    out += ["", "### What improved"]
    for it in ev["improved"]:
        out.append(f"- {dot(it['point'])} You said: {q(it['ev'], practice=True)}."
                   + (f" In the original call: {q(it['original'])}." if it.get("original") else ""))
    if not ev["improved"]:
        out.append("- No improvement could be tied to something you said in this practice.")
    out += ["", "### What still needs work"]
    for it in ev["still_weak"]:
        out.append(f"- {dot(it['point'])}" + (f" You said: {q(it['ev'], practice=True)}." if it["ev"] else "")
                   + (f" **Try:** “{bare(it['try'])}”" if it["try"] else ""))
    if not ev["still_weak"]:
        out.append("- Nothing further was flagged.")
    if ev["repeated_mistake"]:
        out += ["", "### Where the original mistake came back"]
        out += [f"- {q(it['ev'], practice=True)}. {it['note']}" for it in ev["repeated_mistake"]]
    if ev["criteria_met"]:
        out += ["", "### What this practice was looking for"]
        for it in ev["criteria_met"]:
            mark = "✅" if it["met"] else "❌"
            out.append(f"- {mark} {dot(it['criterion'])}" + (f" {q(it['ev'], practice=True)}" if it["ev"] else ""))
    if ev["vs_original"]:
        out += ["", "### Compared with the original call", ev["vs_original"]]
    ne = ev["next_exercise"]
    out += ["", "### Next exercise", f"**{ne['title']}:** {ne['instructions']}"]
    if task:
        out.append(f"Saved as task **{task['id']}**.")
    if footer:
        again = (f"another round with {p['scenario']['customer_name'].split()[0]} on the same skill"
                 if p.get("customer_key") else "a new customer on the same skill")
        out += ["", "---", f"**Next:** `practice again` for {again}, or `practice {p['id']}` to reopen this session."]
    return "\n".join(out)


# ---------- history, employee, manager ----------

def history_view(calls: list[dict], practices: list[dict], tasks: list[dict]) -> str:
    if not calls:
        return ("## Call history\nNo calls are saved in this workspace yet. Send a transcript to start: see `help` "
                "for the format.")
    out = [f"## Call history · {len(calls)} call{'s' if len(calls) != 1 else ''} saved", "",
           "| Call | Saved (UTC) | Department | Employee | Customer | Average | Top coaching priority |",
           "|---|---|---|---|---|---|---|"]
    for c in reversed(calls):
        a = c["analysis"]
        top = a["top3"][0]["title"] if a["top3"] else "—"
        avg = f"{a['avg']}/5" if a["avg"] is not None else "Not scored"
        out.append(f"| **{c['id']}** | {when(c['created_at'])[:16]} | {dept_label(c['department'])} | "
                   f"{cell(c['employee'])} | {cell(c['customer'])} | {avg} | {cell(top)} |")
    out += ["", f"### Practice sessions · {len(practices)}"]
    out += [practice_line(p) for p in reversed(practices)] or ["- None yet. Reply `practice` after an analysis."]
    open_t = [t for t in tasks if t["status"] != "done"]
    out += ["", f"### Follow-up tasks · {len(open_t)} open, {len(tasks) - len(open_t)} done"]
    out += [task_line(t) for t in open_t[:8]] or ["- No open tasks."]
    out += ["", "Open a full record with `call C-XXXX` or `practice P-XXXX`. See one person's development with "
                "`employee <name>`."]
    return "\n".join(out)


def employee_view(name: str, dept: str, calls: list[dict], trend: dict, practices: list[dict],
                  tasks: list[dict]) -> str:
    n = len(calls)
    out = [f"## {name} · {dept_label(dept)} · {n} call{'s' if n != 1 else ''} on record", f"*{trend['caveat']}*", ""]
    head = "| Criterion | " + " | ".join(f"{c['id']} ({c['created_at'][5:10]})" for c in calls) + " | Average | Low in |"
    out += [head, "|---|" + "---|" * (n + 2)]
    for row in trend["rows"]:
        scores = " | ".join(sc(s) if s is not None else "n/s" for _, s in row["series"])
        avg = f"{row['avg']}" if row["avg"] is not None else "—"
        low = f"{len(row['low_in'])} of {row['scored']}" if row["scored"] else "—"
        out.append(f"| {row['label']} | {scores} | {avg} | {low} |")
    call_avgs = " | ".join(f"**{a}**" if a is not None else "—" for _, a in trend["call_avgs"])
    out.append(f"| **Call average** | {call_avgs} | **{trend['avg'] if trend['avg'] is not None else '—'}** | |")
    out.append("")
    out.append("*n/s = not scored (not enough evidence). \"Low in\" counts calls scored 2 or under, out of calls "
               "where the criterion was scored.*")
    if n > 1:
        def names(rows, how):
            return "; ".join(how(r) for r in rows) or "none"
        out += ["", "### Development",
                "- **Recurring weaknesses:** " + names(trend["recurring"], lambda r: f"{r['label']} (low in "
                                                       f"{len(r['low_in'])} of {r['scored']} calls)"),
                "- **New in the latest call:** " + names(trend["new_low"], lambda r: f"{r['label']} ({sc(r['now'])})"),
                "- **Improved since the call before:** " + names(trend["improved"], lambda r: f"{r['label']} "
                                                                 f"({sc(r['before'])} → {sc(r['now'])})"),
                "- **Lower than the call before:** " + names(trend["declined"], lambda r: f"{r['label']} "
                                                             f"({sc(r['before'])} → {sc(r['now'])})"),
                "- **Consistent strengths:** " + names(trend["steady"], lambda r: f"{r['label']} (4 or more in "
                                                       f"{len(r['high_in'])} of {r['scored']} calls)")]
    else:
        lows = [r for r in trend["rows"] if r["low_in"]]
        highs = [r for r in trend["rows"] if r["high_in"]]
        out += ["", "### In the one call on record",
                "- **Scored 2 or under:** " + ("; ".join(r["label"] for r in lows) or "none"),
                "- **Scored 4 or more:** " + ("; ".join(r["label"] for r in highs) or "none")]
    out += ["", "### Calls"]
    for c in reversed(calls):
        a = c["analysis"]
        top = a["top3"][0]["title"] if a["top3"] else "—"
        out.append(f"- **{c['id']}** · {when(c['created_at'])} · with {c['customer']} · average "
                   f"{a['avg'] if a['avg'] is not None else 'n/a'}/5 · top priority: {top}")
    out += ["", "### Practice sessions"]
    out += [practice_line(p) for p in reversed(practices)] or ["- None yet."]
    done = [p for p in practices if p["status"] == "evaluated"]
    if done:
        last = done[-1]
        ev = last["evaluation"]
        out.append(f"- Latest feedback ({last['id']}): {ev['vs_original'] or ev['focus_why']}")
    out += ["", "### Follow-up tasks"]
    out += [task_line(t) for t in tasks] or ["- None."]
    return "\n".join(out)


def employees_view(groups: list[tuple[str, str, list[dict]]]) -> str:
    if not groups:
        return "## Employees\nNo employees yet. They appear here once a call is analysed."
    out = ["## Employees", "", "| Employee | Department | Calls | Average | Latest call |", "|---|---|---|---|---|"]
    for name, dept, calls in groups:
        avgs = [c["analysis"]["avg"] for c in calls if c["analysis"]["avg"] is not None]
        avg = f"{round(sum(avgs) / len(avgs), 1)}/5" if avgs else "—"
        out.append(f"| **{cell(name)}** | {dept_label(dept)} | {len(calls)} | {avg} | {calls[-1]['id']} "
                   f"({when(calls[-1]['created_at'])[:10]}) |")
    out += ["", "Open one with `employee <name>`."]
    return "\n".join(out)


def manager_view(ov: dict, open_tasks: int) -> str:
    if not ov["n_calls"]:
        return ("## Team performance · manager view\nNo calls are saved in this workspace yet, so there is nothing "
                "to report. Analyse a call first.")
    d = ov["departments"]
    n_emp = sum(len(x["employees"]) for x in d.values())
    parts = ", ".join(f"{x['calls']} {dept_label(k)}" for k, x in d.items())
    out = ["## Team performance · manager view",
           f"Built from **{ov['n_calls']} saved call{'s' if ov['n_calls'] != 1 else ''}** ({parts}) by {n_emp} "
           f"employee{'s' if n_emp != 1 else ''} in this workspace. No new AI analysis was run to show this.", ""]
    if ov["n_calls"] < 20:
        out.append(f"> **Sample size:** {plural(ov['n_calls'], 'call')} cannot represent a team or a company. Read every "
                   f"figure as \"in the calls on record\", and check it against more calls before acting on it.")
    for dept, x in d.items():
        label = dept_label(dept)
        out += ["", f"### {label} · {x['calls']} call{'s' if x['calls'] != 1 else ''} · "
                    f"{len(x['employees'])} employee{'s' if len(x['employees']) != 1 else ''}", "",
                "| Employee | Calls | Average | Lowest criteria (calls low of calls scored) | Strongest | Practice |",
                "|---|---|---|---|---|---|"]
        for e in x["employees"]:
            lows = "; ".join(f"{r['label']} ({len(r['low_in'])} of {r['scored']})" for r in e["lows"]) or "none low"
            highs = "; ".join(f"{r['label']} ({r['avg']})" for r in e["highs"]) or "none at 4 or more"
            pr = "; ".join(f"{p['focus']['label']}: {practice_result(p)}" for p in e["practices"][-2:]) or "none"
            out.append(f"| **{cell(e['name'])}** | {e['calls']} | "
                       f"{e['avg'] if e['avg'] is not None else '—'}/5 | {cell(lows)} | {cell(highs)} | {cell(pr)} |")
        out += ["", f"**Most common weaknesses in {label}**"]
        for n, r in enumerate(x["priorities"], 1):
            who = ", ".join(r["low_employees"])
            ex = r["low_example"]
            example = f" Example: {q(ex['ev'])} ({ex['employee']}, {ex['call']})." if ex else ""
            out.append(f"{n}. **{r['label']}**: scored 2 or under in {r['low']} of {plural(r['scored'], 'scored call')} "
                       f"({len(r['low_employees'])} employee{'s' if len(r['low_employees']) != 1 else ''}: {who}), "
                       f"average {r['avg']}/5.{example}")
        if not x["priorities"]:
            out.append("- No criterion scored 2 or under in these calls.")
        out += ["", f"**Strong examples in {label}**"]
        for s in x["strong"]:
            out.append(f"- {s['employee']} · {s['label']} {s['score']}/5 · {q(s['ev'])} ({s['call']})")
        if not x["strong"]:
            best = x["best"]
            out.append(f"- No criterion scored 4 or more in {plural(x['calls'], 'call')} on record, so there is no strong example "
                       f"to share yet." + (f" Highest so far: {best['employee']}, {best['label']} {best['score']}/5 "
                                           f"({best['call']})." if best else ""))
        if len(x["employees"]) > 1:
            out += ["", f"**Comparing {label} employees**",
                    "Averages are comparable only loosely: people handled different customers and different numbers "
                    "of calls."]
            for e in sorted(x["employees"], key=lambda e: -(e["avg"] or 0)):
                out.append(f"- {e['name']}: {e['avg'] if e['avg'] is not None else '—'}/5 over {e['calls']} "
                           f"call{'s' if e['calls'] != 1 else ''}")
        else:
            out += ["", f"*Only one {label} employee has calls on record, so there is nobody to compare with yet.*"]
        out += ["", f"**All {label} criteria**", "",
                "| Criterion | Average | Calls scored | Low in | Employees low |", "|---|---|---|---|---|"]
        for r in x["criteria"]:
            out.append(f"| {r['label']} | {r['avg'] if r['avg'] is not None else '—'} | {r['scored']} | {r['low']} | "
                       f"{cell(', '.join(r['low_employees'])) or '—'} |")
    out += ["", "### Team coaching plan"]
    step = 0
    for dept, x in d.items():
        for r in x["priorities"]:
            step += 1
            out.append(f"{step}. **{dept_label(dept)} · {r['label']}** for {', '.join(r['low_employees'])}. "
                       f"Evidence: low in {r['low']} of {plural(r['scored'], 'scored call')}"
                       + (f", and named a top-3 priority in {plural(r['top3'], 'call analysis').replace('analysiss', 'analyses')}" if r["top3"] else "")
                       + f". Drill: {r['drill']} "
                       f"Then re-check on the next calls.")
    if not step:
        out.append("No coaching priority stands out in the calls on record.")
    out += ["", f"Open follow-up tasks: {open_tasks}. See `tasks`. Open a person with `employee <name>` or a call "
                f"with `call C-XXXX`.",
            "", "*This view covers only the records saved in your workspace. Records from other accounts are never "
                "included.*"]
    return "\n".join(out)


def rubric_view(dept: str) -> str:
    out = [f"## {dept_label(dept)} rubric · 10 criteria, scored 1 to 5", "",
           "| # | Criterion | What is judged | A 1 looks like | A 5 looks like |", "|---|---|---|---|---|"]
    for n, c in enumerate(criteria(dept), 1):
        out.append(f"| {n} | **{c.label}** | {cell(c.what)} | {cell(c.low)} | {cell(c.high)} |")
    other = "service" if dept == "sales" else "sales"
    out += ["", f"A score needs evidence from the transcript. Without it the criterion is left unscored. "
                f"The {dept_label(other)} rubric is different: `rubric {other}`."]
    return "\n".join(out)
