"""What the user reads for the judge-facing actions: welcome and menu, call patterns, research report, meeting
brief, coaching profile, replay of weak moments, follow-ups, drafts and the weekly review.

Markdown only, short lines, no wide tables, so it reads well in a chat window. No model calls here."""
from __future__ import annotations

from datetime import date

from . import customers as cust
from .demo import LABEL
from .render import bare, dot, plural, sc
from .rubrics import dept_label
from .transcript import seconds

WELCOME = """Hi! I'm Lango Performance Coach 👋

I help you understand how you perform in customer conversations, discover your recurring communication mistakes, and find practical ways to improve.

You don't need to know what to ask. Choose one of the suggestions below and I'll show you how I can help."""

# What the welcome advertises. Every line maps to an action that exists; nothing here is aspirational.
CAPABILITIES = """### Here's what I can help you with
**What I show you**
- 📊 **Performance**: how your calls and meetings went, skill by skill.
- 🔍 **Mistake detection**: the mistakes you repeat, in your own words, and how to correct them.
- 📈 **Progress insights**: what changed across your conversations and practices.

**What I do with you**
- 🎯 **Personalized coaching**: a practice plan built from what you actually said.
- 🎭 **Practice**: I play your customer, then evaluate your answers.
- 🤝 **Real-life preparation**: a brief for your next customer meeting."""

# (button label, what the button sends). The strongest first; the welcome shows all six.
SUGGESTIONS = (
    ("📊 Understand my performance", "Analyze my performance"),
    ("🔍 Discover my mistakes", "What are my most common mistakes?"),
    ("🎯 Build my practice plan", "Build my practice plan"),
    ("🎭 Practice with a customer", "Train me for my next meeting"),
    ("📄 Analyze a sample call", "Analyze a sample call"),
    ("✨ See how it works", "See how it works"),
)

# The four one-tap buttons under the welcome (a card fits four); all six suggestions are listed in the text.
WELCOME_BUTTONS = (("My mistakes", "What are my most common mistakes?"), ("Role-play", "Train me for my next meeting"),
                   ("Sample call", "Analyze a sample call"), ("How it works", "See how it works"))

DEMO_LINE = ("🧪 You start in a **demo workspace** with simulated calls, so every suggestion works straight away. "
             "`menu` shows all actions. To use your own calls, paste a transcript: `sample` shows one to copy.")

MENU = """### Main actions

**1. Analyze my calls**: I review your saved calls and meetings and show your mistakes in your own words.
Try: `Analyze my calls`

**2. Research my customers**: I build a Customer Intelligence Report with dated sources.
Try: `Research Jordan`

**3. Prepare my next meeting**: a one-page brief with what to ask, show, avoid and promise.
Try: `Prepare me for Jordan's meeting`

**4. Train me for a customer**: I play the customer, then evaluate what you actually said.
Try: `Train me for Jordan`

### More actions
- `Analyze my week`
- `Hear my mistakes`
- `Show my Communication DNA`
- `Find my missed commitments`
- `Manage my follow-ups`
- `Create follow-up drafts`
- `Prepare all my customers for next week`"""

DEMO_NOTE = """### Demo workspace
🧪 Everything in the demo is **simulated**: you are **Riley Carter** at Tallyfern (a fictional point-of-sale company) with three fictional customers: **Jordan Lee** (sales), **Sarah Miller** (customer service) and **Alex Morgan** (sales). It is your private copy.

`start guided demo` walks you through it step by step. `reset my demo` starts it again. To use your own calls, paste a transcript (`help` shows the format): it is saved in your own workspace, never in the demo."""

OWN_NOTE = """### Your own workspace
You are in your own workspace. Paste a call transcript to analyse it (`help` shows the format). Type `demo` to go back to the demo workspace with simulated data."""

FORMAT = """### Use your own calls
Send the department, the names and the transcript in one message. Time stamps are optional.

```
analyze sales
Employee: Alex Chen
Customer: Jordan Lee
Transcript:
[00:05] Customer: ...
[00:11] Employee: ...
```

Use `analyze service` for a Customer Service call. Your calls are saved in your own workspace, separate from the demo.

### Other commands
- `history`, `call C-XXXX`, `practice`, `tasks`, `done T-XXXX`, `manager`, `rubric sales`, `rubric service`
- `customers`, `product`, `integrations`
- `demo`, `my workspace`, `reset my demo`

### What I do not do
I work from text transcripts. I do not listen to audio, join live meetings, read your inbox or calendar, or send emails: I only save drafts and tasks. `integrations` shows exactly what is and is not connected."""

GUIDE = (
    ("brief", "my day", "Your command center: today's meetings, what is overdue, and the one thing to do next."),
    ("prepare", "Prepare me for Jordan's meeting", "A one-page brief for the proposal discussion, from Jordan's history."),
    ("train", "Train me for Jordan", "Rehearse it. I play Jordan. Reply two or three times, then type `end`."),
    ("analyze_calls", "Analyze my calls", "Your repeated mistakes across five simulated conversations, with quotes."),
    ("promises", "What did I promise Jordan?", "What you owe Jordan, and what Jordan still owes you."),
    ("drafts", "Create follow-up drafts for Jordan", "An email draft that keeps those promises. Nothing is sent."),
    ("schedule", "Schedule a meeting with Jordan next week", "Pick a free slot in the simulated calendar, then confirm."),
    ("timeline", "What happened with Jordan?", "Everything that changed, on Jordan's timeline."),
)


# ASI:One's message box has a microphone. What is said there reaches the agent as text, so talking works everywhere,
# and in a practice it makes the rehearsal feel like the real call.
# ASI:One sends a message to an agent only when it starts with the agent's @mention.
MENTION_TIP = "💬 **In ASI:One, start each message with `@lango-performance-coach`** so it reaches me."
VOICE_TIP = "🎙️ **You can talk instead of typing:** tap the microphone and speak. I receive your words as text."
PRACTICE_VOICE = ("Answer out loud if you can: tap the microphone and say what you would say on the call. Typing "
                  "works too.")


def welcome(demo: bool = True) -> str:
    """Short on purpose: who I am, what I do, six things to try. The full list of actions is `menu`."""
    tries = "\n".join(f"{n}. {label}: `{send}`" for n, (label, send) in enumerate(SUGGESTIONS, 1))
    return (WELCOME + "\n\n" + CAPABILITIES + "\n\n### Try one\n" + tries + "\n\n"
            + (DEMO_LINE if demo else OWN_NOTE) + "\n\n" + MENTION_TIP + "\n\n" + VOICE_TIP)


def menu(demo: bool) -> str:
    return "## Lango AI · what I can do\n\n" + MENU + "\n\n" + (DEMO_NOTE if demo else OWN_NOTE) + "\n\n" + VOICE_TIP


def help_view(demo: bool) -> str:
    from .version import STARTED, VERSION
    return menu(demo) + "\n\n" + FORMAT + f"\n\n*Agent version {VERSION}, running since {STARTED}.*"


def guide_line(step: int) -> str:
    if step >= len(GUIDE):
        return ("✅ **Guided demo complete.** You have tried every main action. `reset my demo` starts again with a "
                "fresh copy, and `menu` shows everything else.")
    _, command, why = GUIDE[step]
    return f"➡️ **Guided demo, step {step + 1} of {len(GUIDE)}:** type `{command}`. {why}"


def tag(demo: bool) -> list[str]:
    return [LABEL, ""] if demo else []


# ---------- small pieces ----------

def day(iso: str) -> str:
    d = cust.day_of(iso)
    return f"{d.day} {d.strftime('%b')}"


def said(ev: dict, who: bool = False) -> str:
    """A quote with where it comes from: conversation, date and the time stamp printed in the transcript."""
    if not ev or not ev.get("quote"):
        return ""
    src = [ev["call"]] if ev.get("call") else [f"email {ev['email']}"] if ev.get("email") else []
    if who and ev.get("customer"):
        src.append(ev["customer"])
    if ev.get("at"):
        src.append(day(ev["at"]))
    if ev.get("ts"):
        src.append(f"at {ev['ts']}")
    elif ev.get("line") and not ev.get("email"):
        src.append(f"line {ev['line']}")
    return f"“{ev['quote']}” ({' · '.join(src)})"


def kind_of(call: dict) -> str:
    return "meeting" if call.get("kind") == "meeting" else "call"


def call_line(c: dict) -> str:
    a = c["analysis"]
    top = a["top3"][0]["title"] if a["top3"] else ""
    return (f"- **{c['id']}** · {day(c['created_at'])} · {c['customer']} · {dept_label(c['department'])} "
            f"{kind_of(c)} · average {sc(a['avg'])}" + (f"\n  Main issue: {dot(top)}" if top else ""))


def due_text(t: dict, now: date) -> str:
    state, n = cust.due_state(t, now)
    if state == "done":
        return "✅ done"
    if state == "overdue":
        return f"⏰ **overdue by {plural(n, 'day')}** (promised for {day(t['due'])})"
    if state == "due":
        return "🟡 due today" if n == 0 else f"🟡 due {cust.relative(t['due'], now)} ({day(t['due'])})"
    return "⚪ no date was given"


def promise_line(t: dict, now: date) -> str:
    ev = t.get("ev")
    src = f" You said: {said({**ev, 'call': t.get('call_id'), 'at': t.get('made_at')})}." if ev else ""
    again = t.get("again") or []
    if again:
        last = again[-1]
        times = "" if len(again) == 1 else f" ({len(again)} times, latest shown)"
        src += f" Promised again{times}: {said({**last['ev'], 'call': last.get('call_id'), 'at': last['made_at']})}."
    return f"- **{t['id']}** · {due_text(t, now)}: {dot(t['text'])}{src}"


# ---------- demo overview ----------

def demo_overview(me: dict, people: list[dict], calls: list[dict], meetings: list[dict], open_promises: int,
                  now: date) -> str:
    out = ["## Demo workspace", LABEL, "",
           f"**You are {me['name']}**, {me['role'].lower()} at {me['company']}. Product: Tallyfern POS (`product`).",
           "", "### Your customers"]
    for c in people:
        out.append(f"- **{c['name']}** · {c.get('role', '')}, {c.get('company', '')} · "
                   f"{dept_label(c['department'])}\n  {c.get('summary', '')}")
    out += ["", f"### Saved conversations ({len(calls)})"] + [call_line(c) for c in calls]
    if meetings:
        m = meetings[0]
        out += ["", "### Next meeting",
                f"- **{m['title']}** with {', '.join(m['with'])} · {cust.nice_date(m['at'])} "
                f"({cust.relative(m['at'], now)}) · {m['channel']}"]
    out += ["", f"Also saved: 8 emails, {plural(open_promises, 'open promise')} to customers, a product profile.",
            "", "**Start here:** `Analyze my calls`, or `start guided demo` for a step-by-step tour."]
    return "\n".join(out)


def customers_view(people: list[dict], counts: dict, meetings: list[dict], now: date, demo: bool) -> str:
    out = [f"## Your customers · {len(people)}"] + tag(demo)
    if not people:
        return "\n".join(out + ["No customers yet. A customer appears here once you save a conversation with them."])
    for c in people:
        n = counts.get(c["key"], {})
        m = next((x for x in meetings if x.get("customer") == c["key"]), None)
        bits = [plural(n.get("calls", 0), "conversation"), plural(n.get("emails", 0), "email"),
                plural(n.get("open", 0), "open promise")]
        out.append(f"- **{c['name']}**" + (f" · {c['role']}, {c['company']}" if c.get("company") else "")
                   + f" · {dept_label(c['department'])}\n  {' · '.join(bits)}"
                   + (f" · next meeting {cust.relative(m['at'], now)}" if m else "")
                   + (f"\n  Stage: {c['stage']}" if c.get("stage") else ""))
    first = people[0]["name"].split()[0]
    out += ["", f"**Next:** `Research {first}` · `Analyze my previous calls with {first}` · `Train me for {first}`"]
    return "\n".join(out)


def product_view(p: dict | None, demo: bool) -> str:
    if not p:
        return ("## Product knowledge\nNo product information is saved in this workspace, so I will not describe "
                "what your product can do or match it to a customer's needs.\n\nTell me what you sell in one "
                "message, starting with `product:`. For example:\n\n```\nproduct: Acme Desk is a help-desk tool. "
                "It has shared inboxes, SLA timers and a Slack integration. It has no phone support. "
                "Price: $20 per agent per month.\n```\n\nI only use what you write: I never add capabilities, "
                "integrations or prices of my own.")
    out = ["## Product knowledge"] + tag(demo)
    if p.get("text"):
        return "\n".join(out + [f"**{p.get('name', 'Your product')}** (as you described it)", "", p["text"], "",
                                "Replace it with `product: ...`. I only use what is written here."])
    out += [f"**{p['name']}** by {p['company']}. {p['description']}", "", "### Capabilities"]
    out += [f"- **{c['id']} {c['name']}** ({c['plan']}): {c['text']}" for c in p["capabilities"]]
    out += ["", "### Integrations", "- " + "\n- ".join(p["integrations"]), "", "### Limitations"]
    out += [f"- **{x['id']}** {x['text']}" for x in p["limitations"]]
    out += ["", "### Prices", "- " + "\n- ".join(p["pricing"]), "", "### Documented results"]
    out += [f"- **{b['id']}** {b['text']} *({b['source']})*" for b in p["benefits"]]
    out += ["", "### Typical use", "- " + "\n- ".join(p["use_cases"]), "",
            "I only match customer needs to the capabilities listed here. Anything else is reported as a gap."]
    return "\n".join(out)


# ---------- analyze my calls ----------

def _evs(evs: list[dict], who: bool) -> list[str]:
    return [f"- {said(e, who)}" for e in evs[:3]]


def calls_view(calls: list[dict], patterns: dict | None, spots: list[dict], promises: list[dict], now: date,
               demo: bool, customer: dict | None = None, period: str = "", me: str = "",
               analysed: str = "", first: str = "") -> str:
    who = not customer
    scope = f"with {customer['name']}" if customer else (period or "all saved conversations")
    out = [f"## Your calls and meetings · {scope}"] + tag(demo)
    if not calls:
        return "\n".join(out + ["No saved conversations match that."])
    out.append(f"**{plural(len(calls), 'conversation')}**" + (f" by {me}" if me else "")
               + f", {day(calls[0]['created_at'])} to {day(calls[-1]['created_at'])}."
               + (f" {analysed}" if analysed else ""))
    if patterns and patterns.get("headline"):
        out += ["", f"**In one line:** {dot(patterns['headline'])}"]
    out += ["", "### Conversations"] + [call_line(c) for c in calls]

    if len(calls) < 2:
        a = calls[0]["analysis"]
        out += ["", "### What went wrong in this conversation",
                "*One conversation is not enough to call anything a recurring weakness.*"]
        for t in a["top3"]:
            out.append(f"- **{dot(t['title'])}** {dot(t['why'])}" + (f" You said: {said({**t['ev'], 'call': calls[0]['id']})}."
                                                                    if t.get("ev") else ""))
        out += ["", f"**Next:** `call {calls[0]['id']}` for the full analysis · `practice {calls[0]['id']}`"]
        return "\n".join(out)

    if patterns:
        out += ["", "### Repeated mistakes", "*Counted as repeated only when I found it in two or more "
                                             "conversations. Quotes are your own words.*"]
        for n, r in enumerate(patterns["repeated"], 1):
            k = len({e["call"] for e in r["evs"]})
            out += ["", f"**{n}. {dot(r['title'])}**" + (f" ({r['skill']} · {k} conversations)" if r["skill"]
                                                         else f" ({k} conversations)")
                    + (f" {dot(r['explanation'])}" if r["explanation"] else ""), ""]
            out += _evs(r["evs"], who)
            if r["fix"]:
                out.append(f"- **Say instead:** “{bare(r['fix'])}”")
        if not patterns["repeated"]:
            out += ["", "- No mistake was found in two or more conversations."]
        if patterns["seen_once"]:
            out += ["", "### Seen once (not a pattern yet)"]
            for r in patterns["seen_once"]:
                out.append(f"- {dot(r['title'])} {said(r['evs'][0], who)}")
        if patterns["objections"] or patterns["objections_once"]:
            out += ["", "### Objections customers raised"]
            for r in patterns["objections"]:
                out += ["", f"**Repeated:** {dot(r['text'])}", ""] + _evs(r["evs"], who)
            if patterns["objections"] and patterns["objections_once"]:
                out.append("")
            for r in patterns["objections_once"]:
                out.append(f"- Once: {dot(r['text'])} {said(r['evs'][0], who)}")
        if patterns["not_explained"]:
            out += ["", "### Asked by the customer, not clearly answered"]
            for r in patterns["not_explained"]:
                out.append(f"- {dot(r['text'])} {said(r['evs'][0], who)}")
        if patterns["changes"]:
            out += ["", "### Change over time"]
            arrow = {"better": "📈 Better", "worse": "📉 Worse", "same": "➡️ No change"}
            for r in patterns["changes"]:
                out += ["", f"**{arrow[r['direction']]}: {r['skill'].lower()}.** {dot(r['note'])}", ""]
                out += _evs(r["evs"], who)
    else:
        out += ["", "### Weak spots, counted from the saved scores",
                "*A skill is listed as repeated only when it scored 2 or under in two or more conversations.*"]
        for s in [s for s in spots if len(s["low"]) >= 2][:4]:
            out += ["", f"**Repeated: {s['label']}** · 2/5 or under in {len(s['low'])} of {s['scored']} conversations",
                    ""]
            out += [f"- {said(x, who)}" for x in s["low"][:3] if x.get("quote")]
        once = [s for s in spots if len(s["low"]) == 1][:4]
        if once:
            out += ["", "**Seen once (not a pattern yet)**"]
            out += [f"- {s['label']}: {dot(s['low'][0]['why'])}" for s in once]

    open_p = [t for t in promises if t["status"] != "done"]
    if open_p:
        late = [t for t in open_p if cust.due_state(t, now)[0] == "overdue"]
        out += ["", "### Promises you made that are still open",
                f"{plural(len(open_p), 'promise')} open" + (f", {len(late)} overdue" if late else "") + "."]
        out += [promise_line(t, now) for t in (late or open_p)[:3]]
    pn = (patterns or {}).get("practice_next") or {}
    if pn.get("skill"):
        out += ["", f"### Practise next\n**{pn['skill'][0].upper()}{pn['skill'][1:]}.** {dot(pn['why'])}"]
    first = first or (customer or {}).get("name", calls[-1]["customer"]).split()[0]
    out += ["", "---", f"**Next:** `Train me for {first}` · `Hear my mistakes` · `Research {first}` · "
                       f"`call {calls[-1]['id']}` for one conversation in full"]
    return "\n".join(out)


# ---------- research ----------

def research_view(r: dict, customer: dict, promises: list[dict], cust_promises: list[dict], now: date,
                  product_name: str, saved: bool = False) -> str:
    name = customer["name"] + (f", {customer['company']}" if customer.get("company") else "")
    out = [f"## Customer Intelligence Report · {name}"]
    n = len(r["sources"])
    if r["mode"] == "simulated":
        out.append(f"🧪 **Demo research.** The {plural(n, 'source')} below are simulated documents written for this "
                   f"demo (the `.example` addresses do not exist). **No live web search was run.**")
    elif r["mode"] == "live":
        out.append(f"🌐 **Live research.** {plural(n, 'public page')} fetched from the web on "
                   f"{cust.nice_date(r['created_at'])} through {r['provider'] or 'the search provider'}.")
    else:
        out.append("⚠️ **No public research was done.** Live web search is not configured (`integrations` explains "
                   "how to add it), so sections 1 to 4 are empty. I did not invent any company facts. Sections 5 "
                   "onward use only your saved conversations" + (" and your product profile." if r["has_product"]
                                                                 else "."))
    out.append(f"*Report {'saved' if saved else 'created'} {cust.nice_date(r['created_at'])} from "
               f"{plural(n, 'source')}, {plural(r['n_calls'], 'conversation')} and {plural(r['n_emails'], 'email')}"
               + (f" in {r['elapsed']:.0f} s" if not saved else "") + ".*")
    out += ["", "**How to read it:** ✅ found in a source · 🗣 said by the customer · 💡 Lango's hypothesis or "
                "recommendation (not a fact)"]

    def facts(title, key, empty):
        out.extend(["", f"### {title}"])
        for f in r["facts"].get(key, []):
            refs = ", ".join([f["ev"]["source"]] + [a["source"] for a in f["also"]])
            out.append(f"- ✅ {dot(f['fact'])} [{refs}]")
        if not r["facts"].get(key):
            out.append(f"- {empty}")

    none = ("Not checked: the fact check did not finish. Run `refresh research` to try again." if r["facts_failed"]
            else "Nothing verified in the sources." if n else "No sources.")
    facts("1. Customer and company", "overview", none)
    facts("2. Industry and business context", "industry", none)
    facts("3. Recent developments", "developments", none)
    facts("4. Verified business challenges", "challenges", none)
    for c in r["conflicts"]:
        out.append(f"- ⚠️ **Sources disagree** about {c['about']}: [{c['a']['source']}] says “{c['a']['quote']}”, "
                   f"[{c['b']['source']}] says “{c['b']['quote']}”. Check before you use either figure.")

    out += ["", "### 5. What the customer told you they need"]
    out += [f"- 🗣 {dot(x['text'])} {said(x['ev'])}" for x in r["stated_needs"]] or \
           ["- Nothing on record: there is no saved conversation or email where the customer states a need."]
    out += ["", "### 6. Objections and commitments so far"]
    out += [f"- 🗣 Objection: {dot(x['text'])} {said(x['ev'])}" for x in r["objections"]]
    for t in [t for t in promises if t["status"] != "done"][:4]:
        out.append(f"- Your promise, {due_text(t, now)}: {dot(t['text'])}")
    for c in cust_promises[:3]:
        out.append(f"- {customer['name'].split()[0]}'s promise: {dot(c['what'])} {said({**c['ev'], 'call': c['call'], 'at': c['at']})}")
    if not (r["objections"] or promises or cust_promises):
        out.append("- None on record.")
    out += ["", "### 7. Possible needs to confirm", "*Hypotheses. Do not present these to the customer as facts.*"]
    for h in r["hypotheses"]:
        out.append(f"- 💡 {dot(h['text'])}" + (f" Based on: {dot(h['based_on'])}" if h["based_on"] else "")
                   + (f" **Ask:** “{bare(h['ask'])}”" if h["ask"] else ""))
    if not r["hypotheses"]:
        out.append("- None.")
    out += ["", f"### 8 and 9. How {product_name or 'your product'} could help, by capability"]
    if not r["has_product"]:
        out.append("- No product information is saved, so I am not matching needs to capabilities. Add it with "
                   "`product: ...`.")
    for f in r["product_fit"]:
        out.append(f"- **{dot(f['need'])}** → **{f['cap']} {f['cap_name']}**. {dot(f['why'])}"
                   + (f" Show: {dot(f['show'])}" if f["show"] else ""))
    if r["has_product"] and not r["product_fit"]:
        out.append("- No stated need matched a capability in the product profile.")
    out += ["", "### 10. Product limits and gaps"]
    out += [f"- {dot(g['need'])}" + (f" Limit: {dot(g['limit'])}" if g["limit"] else "")
            + (f" 💡 {dot(g['handle'])}" if g["handle"] else "") for g in r["gaps"]] or ["- None identified."]
    out += ["", "### 11. Recommended meeting strategy", f"💡 {r['strategy'] or 'No strategy was returned.'}",
            "", "### 12. Questions to ask"]
    out += [f"{i}. {x}" for i, x in enumerate(r["questions"], 1)] or ["- None."]
    out += ["", "### 13. Suggested demonstration"]
    out += [f"- {dot(x)}" for x in r["demo"]] or ["- None."]
    out += ["", "### 14. Next recommended action", f"💡 {r['next_action'] or 'None.'}",
            "", "### 15. Sources and publication dates"]
    for s in r["sources"]:
        pub = f"published {cust.nice_date(s['published'])}" if s.get("published") else "no publication date found"
        out.append(f"- **[{s['id']}]** {s.get('kind') or 'Web page'} · {s['publisher']} · “{s['title']}” · {pub}"
                   + (" · ⚠️ **older than 12 months, may be out of date**" if s.get("stale") else "")
                   + f"\n  {s['url']}" + (" *(simulated)*" if r["mode"] == "simulated" else ""))
    if not r["sources"]:
        out.append("- None.")
    out.append("\n*Sections 7 to 14 are Lango's suggestions. Check any figure Lango calculated (totals, like-for-like "
               "prices) before you quote it to the customer.*")
    if r["dropped"]:
        out.append(f"*{plural(r['dropped'], 'statement')} from the model {'was' if r['dropped'] == 1 else 'were'} "
                   f"left out because the quote behind {'it' if r['dropped'] == 1 else 'them'} could not be found "
                   f"in a source, a conversation or the product profile.*")
    first = customer["name"].split()[0]
    out += ["", "---", f"**Next:** `Prepare me for {first}'s meeting` · `Train me for {first}` · "
                       f"`refresh research {first}` to run it again"]
    return "\n".join(out)


def research_batch_view(rows: list[tuple[dict, dict | None, str]], demo: bool) -> str:
    out = [f"## Research for your customers · {len(rows)}"] + tag(demo)
    for c, r, err in rows:
        out += ["", f"### {c['name']}" + (f" · {c['company']}" if c.get("company") else "")]
        if not r:
            out.append(f"- ⚠️ Not researched: {err}")
            continue
        mode = {"simulated": "simulated demo sources, no live search", "live": "live public pages",
                "none": "no public research: live search is not configured"}[r["mode"]]
        out.append(f"- Sources: {len(r['sources'])} ({mode})")
        top = next((f for sec in ("developments", "challenges", "overview") for f in r["facts"].get(sec, [])), None)
        if top:
            out.append(f"- ✅ {dot(top['fact'])} [{top['ev']['source']}]")
        if r["stated_needs"]:
            out.append(f"- 🗣 Need: {dot(r['stated_needs'][0]['text'])}")
        if r["product_fit"]:
            f = r["product_fit"][0]
            out.append(f"- Fit: {f['cap']} {f['cap_name']}")
        if r["next_action"]:
            out.append(f"- 💡 Next: {dot(r['next_action'])}")
        out.append(f"- Full report: `Research {c['name'].split()[0]}`")
    return "\n".join(out)


# ---------- meeting brief ----------

def brief_view(b: dict, customer: dict, meeting: dict | None, promises: list[dict], research: dict | None,
               n_calls: int, n_emails: int, now: date, demo: bool, saved: bool = False) -> str:
    first = customer["name"].split()[0]
    title = (meeting["title"] if customer["name"] in meeting["title"] else f"{meeting['title']} with {customer['name']}") \
        if meeting else f"Next conversation with {customer['name']}"
    out = [f"## Meeting brief · {title}"] + tag(demo)
    if meeting:
        out += [f"**When:** {cust.nice_date(meeting['at'])}, {meeting['at'][11:16]} UTC "
                f"({cust.relative(meeting['at'], now)}) · {meeting.get('channel', '')}",
                f"**With:** {', '.join(meeting.get('with', []))}",
                f"**Agenda:** {meeting.get('agenda', 'not given')}",
                f"*{meeting.get('source', 'Meeting saved in this workspace. No calendar is connected.')}*"]
    else:
        out.append("*No meeting with this customer is saved, and I have no access to a calendar. This brief is for "
                   "your next conversation with them.*")
    if b["goal"]:
        out += ["", f"**Goal:** {dot(b['goal'])}"]
    open_p = [t for t in promises if t["status"] != "done"]
    if open_p:
        out += ["", "### Before you walk in: promises still open"] + [promise_line(t, now) for t in open_p[:4]]
    if b["avoid"]:
        out += ["", "### Do not repeat"]
        for a in b["avoid"]:
            out.append(f"- **{a['label']}** (weak in {a['low']} of {a['scored']} conversations with {first})."
                       + (f" You said: {said(a['ev'])}." if a["ev"].get("quote") else "")
                       + f"\n  **Instead:** {dot(a['instead'])}")
    if b["opening"]:
        out += ["", "### Open with", f"“{bare(b['opening'])}”"]
    if b["questions"]:
        out += ["", "### Ask"] + [f"{i}. {x}" for i, x in enumerate(b["questions"], 1)]
    if b["show"]:
        out += ["", "### Show (from the product profile)"]
        out += [f"- **{s['cap']} {s['name']}**: {dot(s['why'])}" for s in b["show"]]
    if b["if_they_say"]:
        out += ["", "### If they say"]
        out += [f"- “{bare(x['they'])}”\n  **You:** “{bare(x['you'])}”" for x in b["if_they_say"]]
    if b["closing"]:
        out += ["", "### Close with", dot(bare(b["closing"]))]
    used = [plural(n_calls, "saved conversation"), plural(n_emails, "email")]
    used.append(f"the research report of {cust.nice_date(research['created_at'])}" if research else
                f"no research report yet (`Research {first}` adds checked facts)")
    out += ["", f"*{'Saved brief. ' if saved else ''}Built from {', '.join(used)}. The wording is Lango's "
                f"suggestion; the quotes and promises are from your records. Check any figure Lango calculated "
                f"(totals, like-for-like prices) before you quote it.*",
            "", "---", f"**Next:** `Train me for {first}` to rehearse this meeting · `Create follow-up drafts`"]
    return "\n".join(out)


# ---------- practice with a customer ----------

def train_brief(p: dict, call: dict, customer: dict | None, meeting: dict | None, now: date, demo: bool) -> str:
    sc_, focus = p["scenario"], p["focus"]
    name = sc_["customer_name"]
    first = name.split()[0]
    out = [f"## Practice {p['id']} · {focus['label']} with {name}"] + tag(demo)
    why = dot(focus["why"])
    if focus.get("quote"):
        why += " You said: " + said({"quote": focus["quote"], "call": call["id"], "at": call["created_at"],
                                     "ts": focus.get("ts"), "line": focus.get("line")}) + "."
    if focus.get("seen_in", 0) >= 2:
        why += f" This skill was weak in {focus['seen_in']} of {focus['scored_in']} conversations."
    out += [f"**Why this practice:** {why}", ""]
    if customer and customer.get("summary"):
        occasion = (f"your {meeting['title'].lower()} {cust.relative(meeting['at'], now)}" if meeting
                    else "your next conversation")
        out.append(f"**The situation:** this rehearses {occasion} with **{name}**, {sc_['customer_role']} at "
                   f"{sc_['company']}. {customer['summary']}")
    else:
        out.append(f"**The situation:** you are {p['employee']}, speaking with **{name}**, {sc_['customer_role']} at "
                   f"{sc_['company']}. {sc_['situation']}")
    out += ["", f"**This practice stays on:** {sc_.get('themes', focus['label'])}.", "",
            f"**How it works:** I play {first} and stay in character"
            + (f", using what {first} told you in your saved conversations" if customer else "")
            + ". It is a simulation, not the real person. There is no feedback during the conversation. "
            + PRACTICE_VOICE + " `hint` if you are stuck, `end` when you are finished to get your evaluation."]
    return "\n".join(out)


# ---------- communication DNA ----------

ICON = {"recurring": "🔴", "weak_once": "🟠", "mixed": "🟡", "strong_once": "🟢", "strength": "🟢", "none": "⚪"}


def _dna_row(r: dict) -> str:
    if r["key"] == "followup":
        return (f"- {ICON[r['status']]} **Follow-up discipline** · counted from your promises: {r['kept']} kept · "
                f"{len(r['overdue'])} overdue · {r['open']} open"
                + ("".join(f"\n  - Overdue: {dot(t['text'])}" for t in r["overdue"][:2])))
    line = f"- {ICON[r['status']]} **{r['label']}** · average {r['avg']}/5 over {plural(r['n'], 'conversation')}"
    if r["status"] == "recurring":
        line += f" · low in {r['low']}"
    ev = r["worst"] if r["status"] in ("recurring", "weak_once", "mixed") else r["best"]
    if ev and ev.get("quote"):
        line += f"\n  {said(ev)}"
    for p in r["practices"][-2:]:
        line += (f"\n  Practice {p['id']} ({day(p['at'])}): {sc(p['before'])} in the call → {sc(p['after'])} in "
                 f"practice")
    return line


def dna_view(d: dict, me: str, demo: bool, mode: str = "dna") -> str:
    title = {"dna": "Your Communication DNA", "weak": "Your biggest weaknesses", "progress": "Your progress",
             "plan": "Your improvement plan"}[mode]
    out = [f"## {title}" + (f" · {me}" if me else "")] + tag(demo)
    if not d["n_calls"]:
        return "\n".join(out + ["There are no saved conversations yet, so there is nothing to build a profile from."])
    out.append(f"*Built from {plural(d['n_calls'], 'saved conversation')} and "
               f"{plural(d['n_practices'], 'evaluated practice')}. Scores and quotes are evidence. The labels "
               f"(recurring, strength) are Lango's reading of them. Nothing here describes your personality or "
               f"emotions.*")
    rows = d["rows"]
    if mode == "plan":
        out += ["", "### Three things to work on, in order"]
        for n, r in enumerate(d["weakest"][:3], 1):
            if r["key"] == "followup":
                out.append(f"**{n}. Follow-up discipline.** {len(r['overdue'])} of your promises are overdue. "
                           f"Clear them first: `Manage my follow-ups`, then `Create follow-up drafts`.")
                continue
            out.append(f"**{n}. {r['label']}** ({'recurring' if r['status'] == 'recurring' else 'seen once'}, "
                       f"average {r['avg']}/5)")
            if r["worst"]:
                out.append(f"- Evidence: {dot(r['worst']['why'])} {said(r['worst'])}")
            out.append(f"- Practise: `Practice {r['label'].lower()}`")
        if not d["weakest"]:
            out.append("No weak spot is on record yet.")
        out += ["", "**Then:** practise the first one today (`Practice my biggest weakness`), and check "
                    "`Show my progress` after your next real conversation."]
        return "\n".join(out)
    if mode == "progress":
        out += ["", "### Movement between your first and latest conversation"]
        moved = [r for r in rows if r["first"] is not None and r["latest"] is not None]
        for r in moved:
            arrow = "📈" if r["latest"] > r["first"] else "📉" if r["latest"] < r["first"] else "➡️"
            out.append(f"- {arrow} **{r['label']}**: {r['first']}/5 → {r['latest']}/5")
        if not moved:
            out.append("- No skill has been scored in two conversations yet.")
        out += ["", "### Practice results"]
        done = [(r["label"], p) for r in rows for p in r["practices"]]
        out += [f"- **{label}** · {p['id']} ({day(p['at'])}): {sc(p['before'])} in the real call → "
                f"{sc(p['after'])} in practice" for label, p in done] or \
               ["- No evaluated practice yet. `Practice my biggest weakness` starts one."]
        out.append("\n*A practice score shows what you did with a simulated customer. It is not proof of improvement "
                   "with real customers until it shows up in a real conversation.*")
        return "\n".join(out)
    groups = (("Recurring weak spots (low in two or more conversations)", ("recurring",)),
              ("Weak once (one conversation: not a pattern yet)", ("weak_once",)),
              ("Mixed", ("mixed",)), ("Strengths", ("strength", "strong_once")))
    if mode == "weak":
        groups = groups[:2]
    for title, statuses in groups:
        got = [r for r in rows if r["status"] in statuses]
        if got:
            out += ["", f"### {title}"] + [_dna_row(r) for r in got]
    if mode == "weak" and not d["weakest"]:
        out.append("\nNo weak spot is on record yet.")
    none = [r["label"] for r in rows if r["status"] == "none"]
    if none and mode == "dna":
        out += ["", "### Not enough evidence yet", "- ⚪ " + ", ".join(none)]
    out += ["", "---", "**Next:** `Build my improvement plan` · `Practice my biggest weakness` · `Show my progress`"]
    return "\n".join(out)


# ---------- hear my mistakes ----------

def moments_view(moments: list[dict], demo: bool, customer: dict | None = None) -> str:
    out = [f"## Hear my mistakes · {plural(len(moments), 'moment')}"
           + (f" with {customer['name']}" if customer else "")] + tag(demo)
    if not moments:
        return "\n".join(out + ["No weak moment with a quote is on record" +
                                (f" for {customer['name']}." if customer else ".")])
    with_audio = [m for m in moments if m.get("recording")]
    if not with_audio:
        out.append("🔇 **There is no audio to play.** These conversations were saved as text transcripts, so I am "
                   "showing your exact words and the time stamps printed in the transcripts. I have not listened to "
                   "any recording.")
    for n, m in enumerate(moments, 1):
        first = m["customer"].split()[0]
        out += ["", f"### {n}. {m['customer']} · {m['title']} · {day(m['at'])}"
                    + (f" · at {m['ts']}" if m.get("ts") else f" · line {m['line']}") + f" ({m['call']})"]
        if m["customer_said"]:
            out.append(f"> **{first}" + (f" ({m['customer_ts']})" if m.get("customer_ts") else "")
                       + f":** {m['customer_said']}")
        out.append("> **You" + (f" ({m['ts']})" if m.get("ts") else "") + f":** {m['quote']}")
        out.append(f"**Why it cost you:** {dot(m['why'])}" + (f" *({m['skill']})*" if m["skill"] else ""))
        if m["better"]:
            out.append(f"**Say instead:** “{bare(m['better'])}”")
        if m.get("recording"):
            secs = seconds(m.get("ts"))
            link = m["recording"] + (f"#t={secs}" if secs is not None else "")
            out.append(f"▶️ [Open your recording" + (f" at {m['ts']}" if secs is not None else "") + f"]({link}) "
                       f"*(the address you supplied; I have not listened to it)*")
    if not with_audio:
        out.append("\n*To get a jump-to-the-moment link, add a line `Recording: https://...` when you send a "
                   "transcript with time stamps. Audio upload and transcription are not built: see `integrations`.*")
    first = (customer or {}).get("name", moments[0]["customer"]).split()[0]
    out += ["", "---", f"**Next:** `Train me for {first}` to rework moment 1 · `Show my Communication DNA`"]
    return "\n".join(out)


# ---------- follow-ups, missed commitments, drafts ----------

def followups_view(groups: list[dict], other: list[dict], now: date, demo: bool) -> str:
    n_open = sum(len(g["open"]) for g in groups) + len(other)
    out = [f"## Follow-ups · {n_open} open"] + tag(demo)
    out.append("*Saved in Lango's database. Lango does not send reminders or notifications, and does not contact "
               "customers.*")
    for g in groups:
        c, m = g["customer"], g["meeting"]
        out += ["", f"### {c['name']}" + (f" · meeting {cust.relative(m['at'], now)}" if m else "")]
        out += [promise_line(t, now) for t in g["open"]]
        for p in g.get("theirs", [])[:2]:
            out.append(f"- Waiting on {c['name'].split()[0]}: {dot(p['what'])}")
    if other:
        out += ["", "### Other tasks"]
        out += [f"- **{t['id']}** ({t.get('kind', 'follow-up')}): {t['text'][:200]}" for t in other[:8]]
    if not n_open:
        out.append("\nNothing is open.")
    out += ["", "---", "**Next:** `done T-XXXX` when you have done one · `Create follow-up drafts` · "
                       "`Find my missed commitments`"]
    return "\n".join(out)


def missed_view(late: list[dict], undated: list[dict], unanswered: list[dict], people: dict, now: date,
                demo: bool) -> str:
    out = [f"## Missed commitments · {len(late)} overdue"] + tag(demo)
    out.append("*A promise is listed only with the line where you made it. A date is set only when you gave one.*")
    out += ["", "### Overdue"]
    for t in late:
        name = (people.get(t.get("customer")) or {}).get("name", "")
        out.append(promise_line(t, now).replace("- **", f"- {name} · **", 1) if name else promise_line(t, now))
    if not late:
        out.append("- None. No dated promise is past its date.")
    if undated:
        out += ["", "### Promised without a date (cannot be late, cannot be trusted either)"]
        for t in undated[:5]:
            name = (people.get(t.get("customer")) or {}).get("name", "")
            out.append(promise_line(t, now).replace("- **", f"- {name} · **", 1) if name else promise_line(t, now))
    if unanswered:
        out += ["", "### Customer questions left without a clear answer"]
        for u in unanswered[:5]:
            out.append(f"- {u['customer']}: {said(u['ev'])}"
                       + (f"\n  You replied: “{u['reply']['quote']}”" if u.get("reply") else ""))
    out += ["", "---", "**Next:** `Create follow-up drafts` · `Manage my follow-ups`"]
    return "\n".join(out)


def drafts_view(drafts: list[dict], demo: bool, fresh: bool = True, skipped: list[str] | None = None) -> str:
    out = [f"## Follow-up drafts · {len(drafts)} {'saved' if fresh else 'on file'}"] + tag(demo)
    out.append("✉️ **Nothing is sent** until you say `send D-XXXX` and confirm the preview.")
    for d in drafts:
        state = {"draft": "draft, not approved", "approved": "approved by you, **not sent**",
                 "sent": f"✅ sent to {d.get('sent_to', '')}"}.get(d["status"], d["status"])
        out += ["", f"### {d['id']} · {d['name']} ({state})", f"**To:** {d['name']}" + (f" <{d['to']}>" if d["to"] else ""),
                f"**Subject:** {d['subject']}", ""]
        out += ["> " + line if line.strip() else ">" for line in d["body"].split("\n")]
        if d.get("covers"):
            out.append(f"\nCovers: {', '.join(d['covers'])}")
        if d.get("amounts_removed"):
            out.append(f"*{plural(d['amounts_removed'], 'calculated amount')} replaced by a placeholder: an amount "
                       f"that is not in your price list or the customer's own messages does not go into a customer "
                       f"email unchecked.*")
    if skipped:
        out.append("\n*No draft for " + ", ".join(skipped) + ": nothing open to follow up.*")
    if drafts:
        out += ["", "---", f"**Next:** `approve {drafts[0]['id']}` marks a draft as approved (it is still not sent) · "
                           f"`done T-XXXX` once you have sent it yourself · `Analyze my week`"]
    return "\n".join(out)


# ---------- week, customers for next week ----------

def week_view(w: dict, now: date, demo: bool, me: str = "") -> str:
    out = [f"## Your week · {day(w['start'])} to {day(w['end'])}"] + tag(demo)
    calls = w["calls"]
    out.append(f"**{plural(len(calls), 'conversation')} this week**" + (f" by {me}" if me else "")
               + f" ({w['all_calls']} saved in total). Counted from saved records, no new analysis was run.")
    out += [call_line(c) for c in calls]
    rep = [s for s in w["spots"] if len(s["low"]) >= 2]
    once = [s for s in w["spots"] if len(s["low"]) == 1]
    if calls:
        out += ["", "### Repeated this week (2/5 or under in two or more conversations)"]
        out += [f"- 🔴 **{s['label']}** · low in {len(s['low'])} of {s['scored']}"
                + next((f"\n  {said(x, True)}" for x in reversed(s["low"]) if x.get("quote")), "")
                for s in rep[:4]] or ["- Nothing repeated this week."]
        if once:
            out.append("- Seen once this week: " + ", ".join(s["label"] for s in once[:6]) + ".")
    if w["improved"] or w["declined"]:
        out += ["", "### Movement (latest conversation against the one before, same department)"]
        out += [f"- 📈 {r['label']} ({who}): {r['before']}/5 → {r['now']}/5" for who, r in w["improved"][:4]]
        out += [f"- 📉 {r['label']} ({who}): {r['before']}/5 → {r['now']}/5" for who, r in w["declined"][:4]]
    out += ["", "### Who needs you first"]
    for n, x in enumerate(w["customers"], 1):
        c, m = x["customer"], x["meeting"]
        bits = []
        if m:
            bits.append(f"{m['title'].lower()} {cust.relative(m['at'], now)}")
        if x["open"]:
            bits.append(plural(len(x["open"]), "open promise")
                        + (f", {len(x['overdue'])} overdue (worst: {plural(x['worst'], 'day')})" if x["overdue"] else ""))
        out.append(f"{n}. **{c['name']}** · " + " · ".join(bits))
    if not w["customers"]:
        out.append("- No open promise or upcoming meeting on record.")
    out += ["", "---", "**Next:** `Prepare all my customers for next week` · `Create follow-up drafts` · "
                       "`Show my Communication DNA`"]
    return "\n".join(out)


def next_week_view(rows: list[dict], now: date, demo: bool) -> str:
    out = [f"## Your customers for next week · {len(rows)}"] + tag(demo)
    out.append("*Counted from saved records. Run the suggested command for the full research or brief.*")
    for n, x in enumerate(rows, 1):
        c, m = x["customer"], x["meeting"]
        first = c["name"].split()[0]
        out += ["", f"### {n}. {c['name']}" + (f" · {c['company']}" if c.get("company") else "")]
        if c.get("stage"):
            out.append(f"- Stage: {c['stage']}")
        out.append(f"- Meeting: {m['title']} {cust.relative(m['at'], now)} ({cust.nice_date(m['at'])})" if m
                   else "- Meeting: none saved")
        if x["last"]:
            out.append(f"- Last contact: {kind_of(x['last'])} {cust.relative(x['last']['created_at'], now)}")
        for t in x["open"][:2]:
            out.append(f"- Open promise, {due_text(t, now)}: {dot(t['text'])}")
        if x["spot"]:
            out.append(f"- Watch out for: **{x['spot']['label']}** (weak in {len(x['spot']['low'])} of "
                       f"{x['spot']['scored']} conversations with {first})")
        out.append(f"- Research: {'report saved ' + cust.nice_date(x['research']['created_at']) if x['research'] else 'not done yet'}")
        cmd = (f"`Prepare me for {first}'s meeting`" if m else f"`Create follow-up drafts`" if x["open"]
               else f"`Research {first}`")
        out.append(f"- **Do next:** {cmd}")
    if not rows:
        out.append("\nNo customers on record.")
    out += ["", "---", "**Next:** `Research all my customers for next week` runs the research for each of them."]
    return "\n".join(out)


# ---------- integrations ----------

def integrations_view(rows: list[dict]) -> str:
    out = ["## Integrations · what is really connected",
           "*I say “connected” only when a working connection exists in this installation.*", ""]
    for r in rows:
        out.append(f"- {r['icon']} **{r['name']}**: {r['state']}\n  {r['note']}")
    out += ["", "The demo needs none of these: it runs on simulated data."]
    return "\n".join(out)


# ---------- short replies (chat): the essentials in a few lines; the full version is one tap away ----------

def _cut(text, n: int) -> str:
    text = " ".join(str(text or "").split()).strip("“”\"")
    return text if len(text) <= n else text[:n].rsplit(" ", 1)[0].rstrip(",;:.") + "…"


def when_short(iso: str, now: date) -> str:
    from datetime import datetime
    dt = datetime.fromisoformat(iso)
    d = (dt.date() - now).days
    day_s = "today" if d == 0 else "tomorrow" if d == 1 else f"{dt.strftime('%a')} {dt.day} {dt.strftime('%b')}"
    return f"{day_s} {dt.strftime('%H:%M')}"


def brief_short(b: dict, customer: dict, meeting: dict | None, promises: list[dict], now: date, demo: bool) -> str:
    head = f"**Prep · {customer['name']}**"
    if meeting:
        head += f" · {when_short(meeting['at'], now)} · {meeting['title'].replace(' with ' + customer['name'], '')}"
    lines = [head + (" · 🧪 demo" if demo else "")]
    if b.get("goal"):
        lines.append(f"🎯 {_cut(b['goal'], 150)}")
    if b.get("opening"):
        lines.append(f"1️⃣ Open: “{_cut(b['opening'], 160)}”")
    if b.get("questions"):
        lines.append(f"2️⃣ Ask: “{_cut(b['questions'][0], 150)}”")
    if b.get("avoid"):
        a = b["avoid"][0]
        lines.append(f"3️⃣ Avoid: {a['label'].lower()} (weak in {a['low']} of {a['scored']} calls with them)")
    late = sorted([t for t in promises if t["status"] != "done"], key=lambda t: cust.due_state(t, now)[0] != "overdue")
    if late:
        t = late[0]
        state, n = cust.due_state(t, now)
        lines.append(f"⏰ You still owe: {_cut(t['text'], 90)}" + (f" ({n} days late)" if state == "overdue" else ""))
    return "\n".join(lines)


OUTCOME_SHORT = {"confirmed_resolved": "resolved", "agreed_next_step": "next step agreed", "not_resolved": "not resolved",
                 "unclear": "outcome unclear"}


def analysis_short(call: dict, new_promises: int, repeated: int, speakers_note: str = "") -> str:
    a = call["analysis"]
    out = (a.get("outcome") or {}).get("status")
    lines = [f"📞 **{call['customer']} · {sc(a['avg'])}** · {dept_label(call['department'])} call with "
             f"{call['employee']} · {OUTCOME_SHORT.get(out, 'outcome unclear')} · {call['id']}"]
    if speakers_note:
        lines.append(f"_{speakers_note}_")
    lines += [f"⚠️ {f}" for f in call.get("flags") or []]
    if a.get("avg") is None:
        lines.append("No criterion could be scored: the transcript does not show enough of the conversation.")
    if a.get("strengths"):
        lines.append(f"✅ {_cut(a['strengths'][0]['point'], 120)}")
    if a.get("top3"):
        lines.append("**Fix first:**")
        lines += [f"{i}. {t['title']}" + (f": {_cut(t.get('drill'), 100)}" if t.get("drill") else "")
                  for i, t in enumerate(a["top3"][:3], 1)]
    if a.get("ideal"):
        lines.append(f"💬 Try: “{_cut(a['ideal'], 170)}”")
    saved = [f"{plural(new_promises, 'promise')} saved as tasks"] if new_promises else []
    if repeated:
        saved.append(f"{plural(repeated, 'repeated promise')} linked")
    lines.append("📄 Full report attached." + (f" {' · '.join(saved)}." if saved else ""))
    return "\n".join(lines)


def calls_short(calls: list[dict], patterns: dict | None, spots: list[dict], demo: bool,
                customer: dict | None = None) -> str:
    avgs = [c["analysis"]["avg"] for c in calls if c["analysis"].get("avg") is not None]
    avg = f"{round(sum(avgs) / len(avgs), 1):g}/5" if avgs else "n/a"
    lines = [f"📊 **{plural(len(calls), 'call')}" + (f" with {customer['name']}" if customer else "")
             + f" · average {avg}**" + (" · 🧪 demo" if demo else "")]
    if patterns and patterns.get("headline"):
        lines.append(f"💡 {_cut(patterns['headline'], 160)}")
    if len(calls) < 2:
        lines.append("One call is not a pattern yet. Biggest fix:")
        lines += [f"{i}. {t['title']}" for i, t in enumerate(calls[0]["analysis"].get("top3", [])[:3], 1)]
        return "\n".join(lines)
    rep = (patterns or {}).get("repeated") or []
    if rep:
        lines.append("**Repeated mistakes:**")
        for i, r in enumerate(rep[:3], 1):
            k = len({e["call"] for e in r["evs"]})
            lines.append(f"{i}. {r['title']} ({k} calls)" + (f"\n   Try: “{_cut(r['fix'], 110)}”" if r.get("fix") else ""))
    elif spots:
        lines.append("**Weakest skills:**")
        lines += [f"{i}. {s['label']} (low in {len(s['low'])} of {s['scored']})" for i, s in enumerate(spots[:3], 1)]
    return "\n".join(lines)


def research_short(r: dict, customer: dict, demo: bool) -> str:
    lines = [f"🔎 **{customer['name']}**" + (f" · {r['company']}" if r.get("company") else "")
             + (" · 🧪 simulated sources" if demo or r.get("mode") == "simulated" else "")]
    needs = r.get("stated_needs") or []
    if needs:
        lines.append(f"🗣 Needs: {_cut('; '.join(n['text'] for n in needs[:2]), 150)}")
    objs = r.get("objections") or []
    if objs:
        lines.append(f"⚠️ Pushback: {_cut(objs[0]['text'], 120)}")
    fit = r.get("product_fit") or []
    if fit:
        lines.append(f"✅ Show: {fit[0]['cap_name']} ({_cut(fit[0]['why'], 110)})")
    if r.get("questions"):
        lines.append(f"❓ Ask: “{_cut(r['questions'][0], 130)}”")
    if r.get("next_action"):
        lines.append(f"👉 {_cut(r['next_action'], 160)}")
    return "\n".join(lines)


def train_short(p: dict, demo: bool, call_id: str = "") -> str:
    sc_, focus = p["scenario"], p["focus"]
    name = sc_["customer_name"]
    why = _cut(focus["why"], 150) + (f" (based on call {call_id})" if call_id else "")
    return "\n".join([
        f"🎭 **Rehearsal with {name}** · {focus['label'].lower()} · attempt {p.get('attempt', 1)} · difficulty "
        f"{p.get('difficulty', 1)} of 3" + (" · 🧪 demo" if demo else ""),
        f"Why: {why}",
        f"Stays on: {_cut(sc_.get('themes', focus['label']), 100)}",
        f"I play {name.split()[0]} (a simulation). Answer as you would on the call; 🎙️ works. "
        "`hint` if stuck · `end` for feedback."])


def feedback_short(p: dict, task: dict | None) -> str:
    ev, focus = p["evaluation"], p["focus"]
    lines = [f"🎯 **{focus['label']}: {sc(focus.get('score'))} → {sc(ev['focus_score'])}** · practice {p['id']}"]
    if ev.get("note") and ev["focus_score"] is None:
        lines.append(_cut(ev["note"], 140))
    if ev["improved"]:
        it = ev["improved"][0]
        lines.append(f"✅ {_cut(it['point'], 90)}" + (f": “{_cut(it['ev'].get('quote'), 90)}”" if it.get("ev") else ""))
    if ev["still_weak"]:
        it = ev["still_weak"][0]
        lines.append(f"🔧 {_cut(it['point'], 90)}" + (f" Try: “{_cut(it['try'], 110)}”" if it.get("try") else ""))
    ne = ev["next_exercise"]
    lines.append(f"👉 Next: {ne['title']}" + (f" (saved as {task['id']})" if task else ""))
    lines.append("_A simulated customer is practice, not proof of improvement with real ones._")
    return "\n".join(lines)


def dna_short(d: dict, demo: bool, mode: str = "dna") -> str:
    title = {"dna": "Your Communication DNA", "weak": "Your biggest weaknesses", "progress": "Your progress",
             "plan": "Your improvement plan"}[mode]
    lines = [f"## {title}" + (" · 🧪 demo" if demo else ""),
             f"_{plural(d['n_calls'], 'call')} · {plural(d['n_practices'], 'practice')}_"]
    weak = [r for r in d["weakest"] if r["key"] != "followup"]
    if mode == "progress":
        moved = [r for r in d["rows"] if r.get("first") is not None and r.get("latest") is not None
                 and r["first"] != r["latest"]]
        moved.sort(key=lambda r: -abs(r["latest"] - r["first"]))
        lines += [f"{'📈' if r['latest'] > r['first'] else '📉'} {r['label']}: {r['first']:g} → {r['latest']:g}"
                  for r in moved[:4]] or ["No skill moved yet between your first and latest call."]
        return "\n".join(lines)
    if mode == "plan":
        lines += [f"{i}. **{r['label']}**: `Practice {r['label'].lower()}` (5 min)" for i, r in enumerate(weak[:3], 1)]
        late = next((r for r in d["weakest"] if r["key"] == "followup"), None)
        if late:
            lines.append(f"⏰ Also: {len(late['overdue'])} promises overdue (`Find my missed commitments`).")
        return "\n".join(lines or ["No weak spot on record yet."])
    for r in weak[:3]:
        w = r.get("worst") or {}
        lines.append(f"🔧 **{r['label']}** {r['avg']}/5" + (f": “{_cut(w.get('quote'), 80)}”" if w.get("quote") else ""))
    strong = d["strongest"][:2]
    if strong:
        lines.append("✅ Strong: " + ", ".join(r["label"] for r in strong))
    lines.append("📄 Full report attached.")
    return "\n".join(lines)


def followups_short(groups: list[dict], other: list[dict], now: date, demo: bool) -> str:
    n = sum(len(g["open"]) for g in groups)
    late = sum(g["late"] for g in groups)
    lines = [f"📋 **Follow-ups** · {plural(n, 'open promise')}" + (f" · {late} overdue" if late else "")
             + (" · 🧪 demo" if demo else "")]
    for g in groups[:4]:
        t = g["open"][0]
        state, d = cust.due_state(t, now)
        lines.append(f"• **{g['customer']['name']}** ({len(g['open'])}): {_cut(t['text'], 70)}"
                     + (f" · {d} days late" if state == "overdue" else ""))
    if other:
        lines.append(f"• {plural(len(other), 'other task')} (`tasks`)")
    return "\n".join(lines if n or other else lines + ["Nothing open. 🎉"])


def missed_short(late: list[dict], undated: list[dict], unanswered: list[dict], people: dict, now: date,
                 demo: bool) -> str:
    lines = [f"⏰ **Overdue promises · {len(late)}**" + (" · 🧪 demo" if demo else "")]
    for t in late[:4]:
        who = people.get(t.get("customer") or "", {}).get("name", "")
        lines.append(f"• {_cut(t['text'], 70)}" + (f" · {who}" if who else "") + f" · {cust.due_state(t, now)[1]} days late")
    if not late:
        lines.append("Nothing overdue.")
    extra = []
    if undated:
        extra.append(f"{plural(len(undated), 'promise')} with no date")
    if unanswered:
        extra.append(f"{plural(len(unanswered), 'customer question')} never answered")
    if extra:
        lines.append("Also: " + " · ".join(extra))
    return "\n".join(lines)


def week_short(w: dict, demo: bool) -> str:
    calls = w["calls"]
    avgs = [c["analysis"]["avg"] for c in calls if c["analysis"].get("avg") is not None]
    lines = [f"🗓 **Your week** · {plural(len(calls), 'call')}" + (f" · average {round(sum(avgs) / len(avgs), 1):g}/5"
                                                                  if avgs else "") + (" · 🧪 demo" if demo else "")]
    rep = [s for s in w["spots"] if len(s["low"]) >= 2]
    if rep:
        lines.append("🔧 Repeated: " + ", ".join(s["label"] for s in rep[:3]))
    for who, r in w["improved"][:2]:
        lines.append(f"📈 {r['label']} ({who}): {r['before']} → {r['now']}")
    first = w["customers"][:3]
    if first:
        lines.append("👥 Needs you first: " + ", ".join(x["customer"]["name"] for x in first))
    return "\n".join(lines)


MENU_SHORT = """## Lango AI · what I can do
☀️ `my day` · what needs you today
📅 `Prepare me for my next meeting` · then `Rehearse it`
🎧 Send a call recording or transcript · get a scored PDF report
✉️ `check my emails with Jordan` · `send the follow-up to Jordan` (after you confirm)
📆 `Book a follow-up meeting next week`
📄 `send my performance report` · 🎙️ tap the microphone to talk"""


def menu_short(demo: bool) -> str:
    return MENU_SHORT + ("\n🧪 Demo data is simulated. `my workspace` for your own." if demo else
                         "\n`demo` opens a ready-made example.")
