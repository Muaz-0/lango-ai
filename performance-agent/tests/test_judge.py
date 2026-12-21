"""The judge experience: welcome, demo workspace, the main actions and their honesty rules. MOCK tests: the model
is FakeLLM. The demo's call analyses come from coach/demo_seed.json, which was produced by the real engine."""
import re
from datetime import date, timedelta

from conftest import SALES_1, SALES_2, said

from coach import actions
from coach import customers as cust
from coach import demo, demo_content, insights, research, views
from coach.analysis import clean_commitments, topic_for

J = "judge-1"
D = demo.workspace(J)


def test_first_message_is_the_daily_business_brief(svc, llm):
    out = svc.handle(J, "hi")
    text = out[0]["text"]
    assert len(out) == 1 and not llm.calls                                # instant: saved records only
    assert "## Your day" in text and "DEMO DATA — SIMULATED" in text
    order = [text.index(x) for x in ("### Today's meetings", "### Coming up", "### Needs attention",
                                     "### Recent calls", "**▶ Do this next:**")]
    assert order == sorted(order)
    today = text.split("### Today's meetings", 1)[1].split("###", 1)[0]
    assert "Delivery update call" in today and "Sarah Miller" in today and "needs preparation" in today
    assert "Proposal discussion" in text.split("### Coming up", 1)[1].split("###", 1)[0]
    assert "overdue by" in text.split("### Needs attention", 1)[1]
    rec = text.split("**▶ Do this next:**", 1)[1].split("\n", 1)[0]
    assert "Sarah Miller" in rec and "overdue" in rec                     # backed by a real meeting and promise
    sends = [b["send"] for b in out[0]["buttons"]]
    assert sends[0] == "Prepare me for Sarah's meeting" and len(sends) <= 4
    assert all(len(b["label"]) <= 15 for b in out[0]["buttons"])
    assert "@lango-performance-coach" in text and "tap the microphone" in text
    for send in sends:                                                    # no dead buttons
        assert not svc.handle(J, send)[0].get("unknown"), send
    assert "## Your day" in svc.welcome("judge-new")[0]["text"]                       # session start
    assert svc.welcome("judge-new")[0]["text"].startswith("## Lango AI · what I can do")   # and after that the menu


def test_every_welcome_suggestion_does_real_work(svc, llm):
    svc.handle(J, "hi")
    heads = {"Analyze my performance": "## Your Communication DNA", "What are my most common mistakes?":
             "## Your calls and meetings", "Build my practice plan": "## Your improvement plan",
             "Show my progress": "## Your progress", "See how it works": "## Guided demo"}
    for send, head in heads.items():
        assert svc.handle(J, send)[0]["text"].startswith(head), send
    for send, head in {"Analyze my speaking performance": "## Your Communication DNA",
                       "What are my most common speaking mistakes?": "## Your calls and meetings",
                       "Create a personalized 5-minute practice plan": "## Your improvement plan",
                       "Show me how my communication has improved": "## Your progress"}.items():
        assert svc.handle(J, send)[0]["text"].startswith(head), send
    out = svc.handle(J, "Train me for my next meeting")              # today's simulated call with Sarah
    assert "with Sarah Miller" in out[0]["text"] and out[1]["text"].startswith("**Sarah Miller:**")
    svc.handle(J, "quit")


def test_requests_outside_customer_coaching_get_an_honest_answer(svc, llm):
    svc.handle(J, "hi")
    for ask in ("Help me practice a job interview", "Help me use more natural English expressions",
                "Fix my pronunciation"):
        out = svc.handle(J, ask)
        assert out[0]["text"].startswith("That is outside what I do") and "customer conversations" in out[0]["text"]
        assert [b["send"] for b in out[0]["buttons"]][0] == "Train me for Sarah"   # the next meeting's customer
    assert not llm.calls and not svc.store.get_state(J + "::demo").get("practice")   # nothing was started


def test_a_first_message_that_means_nothing_gets_the_welcome_not_an_error(svc, llm):
    out = svc.handle(J, "qwerty asdf")
    assert len(out) == 1 and "## Your day" in out[0]["text"]
    again = svc.handle(J, "qwerty asdf")
    assert "I did not understand that" in again[0]["text"] and "`Analyze my calls`" in again[0]["text"]
    assert "help" in said(svc.handle(J, "help")) and "analyze sales" in said(svc.handle(J, "help"))


def test_first_message_can_be_an_action_and_still_shows_the_welcome(svc, llm):
    out = svc.handle(J, "Analyze my calls")
    assert "## Your day" in out[0]["text"] and "## Your calls and meetings" in out[1]["text"]


def test_analyze_my_calls_uses_saved_engine_results_and_only_real_quotes(svc, llm):
    svc.handle(J, "hi")
    text = said(svc.handle(J, "Analyze my calls"))
    assert not llm.calls                                         # the demo loads saved analyses and patterns
    assert "5 conversations" in text and "simulated data" in text
    for cid in ("C-1A01", "C-1A02", "C-2B01", "C-2B02", "C-3C01"):
        assert f"**{cid}**" in text
    assert "### Repeated mistakes" in text and "two or more" in text
    spoken = " ".join(c["transcript"] for c in demo_content.CONVERSATIONS)
    quotes = re.findall(r"“([^”]+)” \(C-", text)
    assert len(quotes) >= 4 and all(q in spoken for q in quotes)             # every quote is in a transcript
    assert re.search(r"at \d\d:\d\d\)", text)                                # with the time stamp from the transcript
    jordan = said(svc.handle(J, "Analyze my previous calls with Jordan"))
    assert "with Jordan Lee" in jordan and "C-1A01" in jordan and "C-2B01" not in jordan and "C-3C01" not in jordan
    sarah = said(svc.handle(J, "What mistakes did I make with Sarah?"))
    assert "with Sarah Miller" in sarah and "C-2B02" in sarah and "C-1A01" not in sarah
    alex = said(svc.handle(J, "Analyze my calls with Alex"))
    assert "One conversation is not enough to call anything a recurring weakness" in alex
    assert not llm.calls


def test_a_pattern_needs_two_conversations(svc, llm):
    svc.handle(J, "hi")
    calls = svc.store.list_calls(D)[:3]
    found = insights.find_patterns(llm, calls)
    assert [r["title"] for r in found["repeated"]] == ["Pitching before asking"]
    assert len({e["call"] for e in found["repeated"][0]["evs"]}) == 2
    assert [r["title"] for r in found["seen_once"]] == ["Claimed twice but quoted once"]   # demoted, not dropped
    assert "Entirely invented" not in str(found)
    assert len(found["objections"]) == 1 and found["not_explained"][0]["evs"][0]["role"] == "customer"


def test_demo_is_private_per_judge_and_separate_from_own_records(svc, llm):
    svc.handle(J, "hi")
    svc.handle("judge-2", "hi")
    task = cust.commitments(svc.store, D)[0]
    assert "is now **done**" in said(svc.handle(J, f"done {task['id']}"))
    assert all(t["status"] == "open" for t in svc.store.list_tasks(demo.workspace("judge-2")))
    assert svc.store.list_calls(J) == [] and len(svc.store.list_calls(D)) == 5

    out = svc.handle(J, SALES_1)                                 # a real transcript goes to the own workspace
    assert "saved in your own workspace, not in the demo" in out[0]["text"]
    assert len(svc.store.list_calls(J)) == 1 and len(svc.store.list_calls(D)) == 5
    assert svc.status(J)["demo"] is False
    hist = said(svc.handle(J, "history"))
    assert "Alex Chen" in hist and "Riley Carter" not in hist and "C-1A01" not in hist
    mine = said(svc.handle(J, "Analyze my calls"))
    assert "simulated data" not in mine and "Riley" not in mine and "One conversation is not enough" in mine

    back = said(svc.handle(J, "demo"))
    assert "## Demo workspace" in back and "Riley Carter" in back and svc.status(J)["demo"] is True
    assert "Alex Chen" not in said(svc.handle(J, "history"))
    assert "own workspace" in said(svc.handle(J, "my workspace")) and svc.status(J)["demo"] is False
    assert all(c.get("demo") for c in svc.store.list_calls(D)) and not svc.store.list_calls(J)[0].get("demo")


def test_reset_my_demo_restores_the_demo_and_leaves_own_records_alone(svc, llm):
    svc.handle(J, SALES_1)
    svc.handle(J, "demo")
    task = cust.commitments(svc.store, D)[0]
    svc.handle(J, f"done {task['id']}")
    svc.handle(J, "Refresh research Jordan")
    svc.handle(J, "Train me for Jordan")
    svc.handle(J, "Compared with what, exactly?")
    assert svc.store.list_practices(D) and not svc.store.get_record(D, "research", "jordan lee").get("seeded")
    text = said(svc.handle(J, "Reset my demo"))
    assert "Your demo has been reset" in text and "Your own workspace was not touched" in text
    assert not svc.store.list_practices(D) and svc.store.get_record(D, "research", "jordan lee")["seeded"]
    assert all(t["status"] == "open" for t in svc.store.list_tasks(D)) and len(svc.store.list_calls(D)) == 5
    assert svc.store.get_state(D).get("practice") is None and len(svc.store.list_calls(J)) == 1


def test_an_unused_demo_from_an_earlier_day_is_rebuilt_around_today(svc):
    today = cust.today()
    demo.seed(svc.store, D, today - timedelta(days=9))
    assert not cust.meetings(svc.store, D)                                   # its meeting is in the past
    assert demo.ensure(svc.store, D) is True
    jordan = next(m for m in cust.meetings(svc.store, D) if m["id"] == "M-1")
    assert cust.relative(jordan["at"]) == "in 2 days"
    assert demo.ensure(svc.store, D) is False


def test_research_keeps_only_what_a_source_or_the_customer_really_says(svc, llm):
    svc.handle(J, "hi")
    # The demo's reports are built ahead by the same engine, so the first look is instant and makes no model call.
    first = said(svc.handle(J, "Research Jordan"))
    assert not llm.calls and "Customer Intelligence Report · Jordan Lee" in first and "Demo research" in first
    # A refresh runs the checks live; everything below is about what those checks keep and drop.
    text = said(svc.handle(J, "Refresh research Jordan"))
    assert sorted(llm.calls) == ["BUILD THE CUSTOMER STRATEGY", "REPORT VERIFIED FACTS"]
    assert "Customer Intelligence Report · Jordan Lee, Harbour & Vine Cafés" in text
    assert "Demo research" in text and "simulated documents" in text and "No live web search was run" in text
    assert "✅ What the company is. [S1]" in text and "900 staff" not in text       # invented fact dropped
    assert "Sources disagree" in text and "[S1] says" in text and "[S2] says" in text
    assert "🗣 A stated need." in text and "rocket" not in text                       # invented need dropped
    assert "**P1 Multi-site reporting**" in text and "P99" not in text and "Loyalty cards" not in text
    assert "*Hypotheses. Do not present these to the customer as facts.*" in text and "💡 They may be short of time." in text
    assert "No built-in loyalty or gift-card programme." in text
    for s in demo_content.SOURCES["jordan lee"]:
        assert s["url"] in text and s["url"].split("/")[2].endswith(".example")
    assert text.count("published ") == 4 and text.count("older than 12 months") == 1  # the 430-day-old page
    assert "3 statements from the model were left out" in text
    for n in range(1, 16):
        assert re.search(rf"### (8 and )?{n}[. ]", text) or n == 8
    n = len(llm.calls)
    again = said(svc.handle(J, "How can our product help Jordan?"))
    assert len(llm.calls) == n and "Report saved" in again
    assert len(svc.handle(J, "refresh research Jordan")) == 1 and len(llm.calls) == n + 2


def test_research_without_live_search_invents_nothing(svc, llm, monkeypatch):
    monkeypatch.delenv("TAVILY_API_KEY", raising=False)
    svc.handle(J, SALES_1)
    text = said(svc.handle(J, "Research Jordan Lee"))
    assert "REPORT VERIFIED FACTS" not in llm.calls
    assert "No public research was done" in text and "I did not invent any company facts" in text
    assert "- No sources." in text and "✅ What the company is" not in text
    assert "🗣 A stated need." in text and "No product information is saved" in text and "P1" not in text
    n = len(llm.calls)
    nope = said(svc.handle(J, "Research Acme Robotics"))
    assert "I cannot research “Acme Robotics”" in nope and "will not make up facts" in nope and len(llm.calls) == n
    svc.handle(J, "demo")
    assert "is not one of the demo customers" in said(svc.handle(J, "Research Acme Robotics"))


def test_live_research_shows_real_addresses_and_dates(svc, llm, monkeypatch):
    class Stub:
        name, configured = "Stub search", True

        def search(self, company, hint=""):
            return [{"id": "S1", "kind": "Web page", "publisher": "example.org", "title": "About Acme Robotics",
                     "url": "https://example.org/acme", "published": "2026-11-02",
                     "text": "Acme Robotics builds warehouse robots. It was founded in 2019."}]

    monkeypatch.setattr(research, "live_provider", lambda: Stub())
    svc.handle(J, "my workspace")
    text = said(svc.handle(J, "Research Acme Robotics"))
    assert "Live research" in text and "through Stub search" in text and "simulated" not in text
    assert "https://example.org/acme" in text and "published 2 Nov 2026" in text
    assert "✅ What the company is. [S1]" in text and "900 staff" not in text


def test_a_source_date_is_read_or_dropped_but_never_invented():
    """Search services state dates in more than one format. A date we cannot read becomes "no publication date
    found" in the report; it is never guessed."""
    today = date(2026, 12, 20)
    for raw, want in (("2026-11-02", "2026-11-02"),                     # ISO
                      ("2026-11-02T10:30:00Z", "2026-11-02"),           # ISO with a time
                      ("Mon, 02 Nov 2026 10:30:00 GMT", "2026-11-02"),  # RFC 822, as news results often give it
                      ("2026-12-20", "2026-12-20"),                     # today is allowed
                      ("", ""), (None, ""), ("Nov 2026", ""), ("last week", ""),
                      ("2099-01-01", ""), ("1870-01-01", "")):          # implausible dates are dropped
        assert research.published_date(raw, today) == want, raw


def test_meeting_brief_uses_records_and_only_real_capabilities(svc, llm):
    svc.handle(J, "hi")
    text = said(svc.handle(J, "Prepare me for Jordan's meeting"))
    assert llm.calls == ["PREPARE THE MEETING"]
    assert "Meeting brief · Proposal discussion with Jordan Lee" in text and "(in 2 days)" in text
    assert "Dana Vine" in text and "No real calendar is connected" in text
    assert "### Before you walk in: promises still open" in text and re.search(r"\*\*T-[0-9A-F]{4}\*\*", text)
    assert "**P1 Multi-site reporting**" in text and "P77" not in text and "Invented" not in text
    assert "### Do not repeat" in text and "conversations with Jordan" in text and "Ask before offering." in text
    assert "the research report of" in text                                 # the demo's report is used
    assert "C-2B0" not in text and "Sarah" not in text                      # nothing from another customer
    user = llm.users[-1]
    assert "Sarah" not in user and "Alex Morgan" not in user and "Tallyfern POS" in user
    n = len(llm.calls)
    assert "Saved brief." in said(svc.handle(J, "Prepare me for Jordan's meeting")) and len(llm.calls) == n
    week = said(svc.handle(J, "Prepare all my meetings this week"))       # Jordan's saved brief is reused
    assert all(x in week for x in ("Proposal discussion with Jordan Lee", "Delivery update call with Sarah Miller",
                                   "Alex Morgan")) and len(llm.calls) == n + 2


def test_training_stays_on_the_skill_and_is_evaluated_from_what_was_said(svc, llm):
    svc.handle(J, "hi")
    out = svc.handle(J, "Train me for Jordan")
    assert not llm.calls                                         # Jordan's saved profile builds the practice
    brief, opening = out[0]["text"], out[1]["text"]
    p = svc.store.list_practices(D)[-1]
    assert p["customer_key"] == "jordan lee" and p["call_id"] in ("C-1A01", "C-1A02") and p["meeting"] == "M-1"
    assert "with Jordan Lee" in brief and "simulation, not the real person" in brief and "You said: “" in brief
    assert p["focus"]["quote"] in " ".join(c["transcript"] for c in demo_content.CONVERSATIONS)
    assert opening.startswith("**Jordan Lee:**")
    groups, themes = topic_for("sales", p["focus"]["criterion"])
    persona = svc.store.get_record(D, "customer", "jordan lee")["persona"]
    allowed = {t for g, t in persona["facts"] + persona["objections"] if g in groups}
    assert set(p["scenario"]["hidden_facts"]) <= allowed and set(p["scenario"]["objections"]) <= allowed
    assert f"**This practice stays on:** {themes}." in brief

    svc.handle(J, "Before we talk about price, what does the end of the day cost your managers today?")
    system = llm.systems[-1]
    assert themes in system and "Topic boundary" in system and "Stay on it" in system
    if "integration" not in groups:                              # a price practice must not carry integration facts
        off_topic = {t for g, t in persona["facts"] + persona["objections"] if g in ("integration", "technical")}
        assert not off_topic & set(p["scenario"]["hidden_facts"] + p["scenario"]["objections"])
        assert "nothing in writing about Ledgerly" not in system
    note = said(svc.handle(J, "Show my Communication DNA"))      # a command during practice is not sent to Jordan
    assert "You are in practice" in note and llm.calls.count("PLAY THE CUSTOMER") == 1
    svc.handle(J, "So the like-for-like price gap is 15 dollars a site. Shall I send Dana the twelve-month total today?")
    text = said(svc.handle(J, "end"))
    assert llm.calls[-1] == "EVALUATE THE PRACTICE" and "in this practice**" in text
    assert "Before we talk about price" in text and "I never said this" not in text
    assert "Your Communication DNA now includes this practice" in text and "not proof of improvement" in text
    dna = said(svc.handle(J, "Show my Communication DNA"))
    assert f"Practice {p['id']}" in dna and "→ 4/5 in practice" in dna and "1 evaluated practice" in dna

    again = svc.handle(J, "practice again")
    p2 = svc.store.list_practices(D)[-1]
    assert p2["customer_key"] == "jordan lee" and p2["focus"]["criterion"] == p["focus"]["criterion"]
    assert p2["attempt"] == 2 and again[1]["text"].startswith("**Jordan Lee:**")
    svc.handle(J, "quit")


def test_practice_a_named_skill_or_the_biggest_weakness(svc, llm):
    svc.handle(J, "hi")
    svc.handle(J, "Practice handling a price objection")
    p = svc.store.list_practices(D)[-1]
    assert p["department"] == "sales" and p["focus"]["criterion"] in ("pricing", "objections", "value")
    assert "price" in p["scenario"]["themes"] and p["customer_key"] == "jordan lee"
    svc.handle(J, "quit")
    svc.handle(J, "Practice my biggest weakness")
    p = svc.store.list_practices(D)[-1]
    assert p["focus"]["seen_in"] >= 2 and p["customer_key"]
    svc.handle(J, "quit")
    svc.handle(J, "Practice with Sarah")
    p = svc.store.list_practices(D)[-1]
    assert p["customer_key"] == "sarah miller" and p["department"] == "service" and p["call_id"].startswith("C-2B")


def test_hear_my_mistakes_never_pretends_to_play_audio(svc, llm):
    svc.handle(J, "hi")
    text = said(svc.handle(J, "Hear my mistakes"))
    assert not llm.calls and "There is no audio to play" in text and "I have not listened to any recording" in text
    assert "▶️" not in text and "<audio" not in text and re.search(r"> \*\*You \(\d\d:\d\d\):\*\*", text)
    assert "**Say instead:**" in text and "**Why it cost you:**" in text
    one = said(svc.handle(J, "Play the moment where I handled Jordan's objection poorly"))
    assert "with Jordan Lee" in one and "Sarah" not in one and "There is no audio to play" in one

    svc.handle(J, SALES_1.replace("Transcript:\n", "Recording: https://files.example.com/call-17.mp3\nTranscript:\n")
               .replace("Employee: Okay, I'll send", "[01:15] Employee: Okay, I'll send"))
    mine = said(svc.handle(J, "Hear my mistakes"))
    assert "(https://files.example.com/call-17.mp3#t=75)" in mine and "at 01:15" in mine
    assert "I have not listened to it" in mine and "There is no audio to play" not in mine


def test_dna_shows_evidence_and_does_not_call_one_example_a_pattern(svc, llm):
    svc.handle(J, "hi")
    text = said(svc.handle(J, "Show my Communication DNA"))
    assert not llm.calls and "Riley Carter" in text and "5 saved conversations" in text
    assert "Nothing here describes your personality or emotions" in text
    assert "### Recurring weak spots (low in two or more conversations)" in text
    assert "Follow-up discipline" in text and "counted from your promises" in text
    d = insights.communication_dna(svc.store.list_calls(D), [], cust.commitments(svc.store, D))
    assert len(d["rows"]) == 10
    for r in d["rows"]:
        if r["status"] == "recurring":
            assert r["low"] >= 2
    assert "## Your biggest weaknesses" in said(svc.handle(J, "What are my biggest weaknesses?"))
    assert "## Your progress" in said(svc.handle(J, "Show my progress"))
    assert "### Three things to work on, in order" in said(svc.handle(J, "Build my improvement plan"))
    svc.handle(J, SALES_1)                                       # own workspace, one call
    own = said(svc.handle(J, "Show my Communication DNA"))
    assert "Recurring weak spots" not in own and "Weak once (one conversation: not a pattern yet)" in own


def test_follow_ups_come_from_real_promises_and_drafts_are_never_sent(svc, llm):
    svc.handle(J, "hi")
    tasks = cust.commitments(svc.store, D)
    spoken = " ".join(c["transcript"] for c in demo_content.CONVERSATIONS)
    assert len(tasks) >= 5 and all(t["ev"]["quote"] in spoken and t["ev"]["role"] == "employee" for t in tasks)
    late = [t for t in tasks if cust.due_state(t)[0] == "overdue"]
    assert late and {t["customer"] for t in late} >= {"jordan lee", "sarah miller"}
    text = said(svc.handle(J, "Manage my follow-ups"))
    assert "does not send reminders or notifications" in text and "overdue by" in text and "### Jordan Lee" in text
    missed = said(svc.handle(J, "Find my missed commitments"))
    assert f"{len(late)} overdue" in missed and "You said: “" in missed and not llm.calls

    out = said(svc.handle(J, "Create follow-up drafts"))
    assert llm.calls == ["DRAFT FOLLOW UP EMAILS"] * 3 and "Nothing has been sent" in out  # one per customer
    drafts = svc.store.list_records(D, "draft")
    assert {d["name"] for d in drafts} == {"Jordan Lee", "Sarah Miller", "Alex Morgan"} and "Nobody Known" not in out
    assert all(d["status"] == "draft" for d in drafts) and "jordan.lee@harbourandvine.example" in out
    ok = said(svc.handle(J, f"approve {drafts[0]['id']}"))
    assert "It has not been sent" in ok and "not connected to an email account" in ok
    assert "approved by you, **not sent**" in said(svc.handle(J, "drafts"))
    assert svc.store.get_record(D, "draft", drafts[0]["id"])["status"] == "approved"


def test_week_customers_product_and_integrations_are_counted_not_claimed(svc, llm, monkeypatch):
    monkeypatch.delenv("TAVILY_API_KEY", raising=False)
    svc.handle(J, "hi")
    week = said(svc.handle(J, "Analyze my week"))
    assert "4 conversations this week" in week and "(5 saved in total)" in week and "### Who needs you first" in week
    assert "**Jordan Lee**" in week and "**Sarah Miller**" in week and "proposal discussion in 2 days" in week
    nxt = said(svc.handle(J, "Prepare all my customers for next week"))
    assert "Jordan Lee" in nxt and "Research: report saved" in nxt and "`Prepare me for Jordan's meeting`" in nxt
    assert "## Your customers · 3" in said(svc.handle(J, "customers"))
    prod = said(svc.handle(J, "product"))
    assert "Tallyfern POS" in prod and "**P1 Multi-site reporting**" in prod and "simulated" in prod
    integ = said(svc.handle(J, "integrations"))
    assert "✅ **Analysis model (ASI:One)**: connected" in integ
    assert "🧪 **Calendar**: simulated (demo)" in integ                   # the demo calendar is labelled as such
    for name in ("Email (Gmail, Outlook)", "Meet, Zoom, phone systems"):
        assert f"⚪ **{name}**: not connected" in integ
    assert "Audio transcription is not configured. You can still analyze pasted transcripts." in integ
    assert "Public web research**: not configured" in integ and "TAVILY_API_KEY" in integ
    assert "**Reminders**: Lango tasks only" in integ and "No notifications" in integ
    assert not llm.calls
    svc.handle(J, "my workspace")
    own = said(svc.handle(J, "integrations"))
    assert "⚪ **Google Calendar**: not connected" in own and "Google Calendar is not connected." in own
    assert "No product information is saved" in said(svc.handle(J, "product"))
    saved = said(svc.handle(J, "product: Acme Desk is a help-desk tool with shared inboxes. No phone support."))
    assert "Saved your product information" in saved and "shared inboxes" in saved


def test_guided_demo_walks_through_every_main_action(svc, llm):
    svc.handle(J, "hi")
    start = said(svc.handle(J, "start guided demo"))
    assert "step 1 of 8" in start and "`my day`" in start and "about 3 minutes" in start
    assert "step 2 of 8:** type `Prepare me for Jordan's meeting`" in said(svc.handle(J, "my day"))
    assert "step 3 of 8:** type `Train me for Jordan`" in said(svc.handle(J, "Prepare me for Jordan's meeting"))
    assert "Guided demo" not in said(svc.handle(J, "Train me for Jordan"))
    svc.handle(J, "What would Dana need to see to say yes?")
    svc.handle(J, "Then let me send the twelve-month total today.")
    assert "step 4 of 8:** type `Analyze my calls`" in said(svc.handle(J, "end"))
    assert "step 5 of 8" in said(svc.handle(J, "Analyze my calls"))
    assert "step 6 of 8" in said(svc.handle(J, "What did I promise Jordan?"))
    assert "step 7 of 8" in said(svc.handle(J, "Create follow-up drafts for Jordan"))
    pick = svc.handle(J, "Schedule a meeting with Jordan next week")
    assert "step 8 of 8" in said(pick)
    slot = next(b["send"] for b in pick[-1]["buttons"] if b["send"].startswith("Schedule a meeting with Jordan Lee on"))
    pid = re.search(r"\((A-[0-9A-F]{4})\)", said(svc.handle(J, slot))).group(1)
    assert "Scheduled and verified" in said(svc.handle(J, f"confirm {pid}"))
    end = said(svc.handle(J, "What happened with Jordan?"))
    assert "Guided demo complete" in end and "Follow-up with Jordan Lee" in end      # the booked meeting shows up


def test_own_calls_get_promises_saved_as_tasks_and_patterns_across_calls(svc, llm):
    svc.handle(J, SALES_1)
    tasks = cust.commitments(svc.store, J)
    assert len(tasks) == 1 and tasks[0]["text"] == "Send information" and "Invented promise" not in str(tasks)
    made = cust.day_of(tasks[0]["made_at"])
    assert tasks[0]["due"] == (made + timedelta(days=1)).isoformat() and tasks[0]["customer"] == "jordan lee"
    svc.handle(J, SALES_2)
    n = len(llm.calls)
    assert svc.working_notice(J, "Analyze my calls")
    text = said(svc.handle(J, "Analyze my calls"))
    assert llm.calls[n:] == ["FIND PATTERNS ACROSS CONVERSATIONS"] and "2 conversations" in text
    assert "**1. Pitching before asking.**" in text and "### Seen once (not a pattern yet)" in text
    assert svc.working_notice(J, "Analyze my calls") is None
    assert len(said(svc.handle(J, "Analyze my calls"))) > 100 and len(llm.calls) == n + 1     # saved, not re-run
    llm.fail = "FIND PATTERNS ACROSS CONVERSATIONS"
    svc.store.delete_records(J, "patterns")
    fallback = said(svc.handle(J, "Analyze my calls"))
    assert "counted from the saved scores" in fallback and "Repeated: " in fallback


def test_a_draft_never_carries_the_models_own_arithmetic():
    known = "Plus: $89 per location per month. Paying for 12 months in advance: 10% off. QuickTill is 49 dollars."
    body = "Plus is $89 per location. For six sites that is $534 a month, or $5,766.80 a year. QuickTill is 49 dollars."
    text, removed = insights.guard_amounts(body, known)
    assert removed == 2 and "$89" in text and "49 dollars" in text and "534" not in text and "5,766" not in text
    assert text.count("[amount: calculate and check]") == 2


def test_one_spoken_sentence_is_one_promise_and_in_call_actions_are_not_promises():
    from coach.analysis import clean_commitments
    turns = [{"role": "customer", "label": "C", "text": "Where is my order?"},
             {"role": "employee", "label": "E", "text": "Let me look at the order now."},
             {"role": "employee", "label": "E", "text": "I'll check with the warehouse and call you back tomorrow."}]
    raw = {"commitments": [
        {"who": "employee", "what": "Look at the order", "due": "", "quote": "Let me look at the order now."},
        {"who": "employee", "what": "Check with the warehouse", "due": "", "quote": "I'll check with the warehouse"},
        {"who": "employee", "what": "Call the customer back", "due": "tomorrow",
         "quote": "I'll check with the warehouse and call you back tomorrow."}]}
    got, _ = clean_commitments(raw, turns)
    assert len(got) == 1 and got[0]["due"] == "tomorrow" and got[0]["ev"]["line"] == 3
    assert got[0]["what"] == "Check with the warehouse; call the customer back"


def test_a_promise_made_again_is_one_task_and_an_offer_is_not_a_promise(svc, llm):
    svc.handle(J, "hi")
    jordan = [t for t in cust.commitments(svc.store, D) if t["customer"] == "jordan lee"]
    first = next(t for t in jordan if t.get("ref") == "C-1A01#0")
    assert first.get("again") and first["again"][0]["call_id"] == "C-1A02"        # linked, not a second task
    assert not any(re.search(r"\bdiscount|percent\b", t["text"], re.I) for t in cust.commitments(svc.store, D))
    brief = said(svc.handle(J, "Find my missed commitments"))
    assert "Promised again" in brief

    turns = [{"role": "employee", "text": "I'll send the price list tomorrow.", "line": 1},
             {"role": "employee", "text": "And I could do 20 percent off if you sign now.", "line": 2}]
    raw = {"commitments": [
        {"who": "employee", "what": "Send the price list", "due": "tomorrow",
         "quote": "I'll send the price list tomorrow.", "restates": "C-9#0"},
        {"who": "employee", "what": "Offer 20 percent off for signing now", "due": "",
         "quote": "And I could do 20 percent off if you sign now.", "restates": ""}]}
    kept, _ = clean_commitments(raw, turns, {"C-9#0"})
    assert [k["what"] for k in kept] == ["Send the price list"] and kept[0]["restates"] == "C-9#0"
    kept, _ = clean_commitments(raw, turns, set())                              # an unknown link is dropped
    assert "restates" not in kept[0]


def test_every_answer_can_be_navigated_with_buttons(svc, llm):
    out = svc.handle(J, "hi")
    assert out[0]["card"] and len(out[0]["buttons"]) == 4
    for ask in ("Analyze my calls", "Show my Communication DNA", "Hear my mistakes", "integrations",
                "Find my missed commitments", "Reset my demo"):
        out = svc.handle(J, ask)
        assert all(r["card"] for r in out if r["buttons"]), ask                     # ASI:One shows buttons in a card
        # a way back to the menu, unless the card is already full with four next steps
        assert out[-1]["buttons"] and (len(out[-1]["buttons"]) == 4 or out[-1].get("home") or any(
            b["send"] in ("menu", "help") for r in out for b in r["buttons"])), ask
    out = svc.handle(J, "Train me for Jordan")
    line = out[-1]
    assert line["text"].startswith("**Jordan Lee:**") and line["card"] == "Your turn: say or type your reply"
    assert [b["send"] for b in line["buttons"]] == ["hint", "end", "quit"]
    out = svc.handle(J, "Compared with what, exactly?")
    assert [b["send"] for b in out[0]["buttons"]] == ["hint", "end", "quit"] and "menu" not in str(out)
    out = svc.handle(J, "quit")
    assert "menu" in [b["send"] for b in out[-1]["buttons"]]


def test_a_draft_may_carry_a_total_the_price_list_gives_but_not_a_wrong_one():
    figures = insights.price_figures(demo_content.PRODUCT)
    body, removed = insights.guard_amounts("Six sites on Plus: $6,408 a year, or $5,767.20 paid in advance. Not $5,766.80.",
                                  "", figures)
    assert "$6,408" in body and "$5,767.20" in body and "[amount: calculate and check]" in body and removed == 1



def test_the_department_prefix_is_trusted_however_the_message_arrives(svc, llm):
    t = ("Alex: Thanks for joining.\nJamie: Does it fit our workflow?\nAlex: I can do 20 percent off if you sign "
         "today.\nJamie: That does not answer my question.")
    for i, text in enumerate(("analyze sales " + t.replace("\n", " "),               # one line, prefix included
                              "Please analyze this sales call transcript:\n" + t,   # reworded by a chat assistant
                              "**analyze sales**\n" + t)):
        out = svc.handle(f"prefix-{i}", text)
        assert "Sales** call or a **Customer Service** call" not in said(out), text[:40]   # the prefix is trusted
        assert [b["send"] for b in out[-1]["buttons"]] == ["Alex", "Jamie"]               # only who the employee is
        assert "## Call C-" in said(svc.handle(f"prefix-{i}", "Alex")) 


def test_a_sample_call_shows_the_format_and_can_be_analysed_in_one_tap(svc, llm):
    svc.handle(J, "hi")
    out = svc.handle(J, "What transcript should I send?")
    assert "## A sample call to try" in out[0]["text"] and "Employee: Alex Reed" in out[0]["text"] and not llm.calls
    assert out[0]["buttons"][0]["send"] == "Analyze a sample call"
    assert svc.working_notice(J, "Analyze a sample call").startswith("Reading the sample call")
    text = said(svc.handle(J, "Analyze a sample call"))
    assert "## Call C-" in text and "Alex Reed" in text and "own workspace" in text
    assert "Sales** call or a **Customer Service** call" not in text


def test_a_customer_can_be_named_by_their_company(svc, llm):
    svc.handle(J, "hi")
    for text, who in (("Tell me about Harbour & Vine", "jordan lee"), ("research greenway", "alex morgan"),
                      ("what about Miller's Bakehouse?", "sarah miller")):
        assert [c["key"] for c in cust.find(svc.store, D, text)] == [who], text
    assert cust.find(svc.store, D, "research the weather") == []


def test_naming_a_demo_customer_from_your_own_workspace_goes_back_to_the_demo(svc, llm):
    svc.handle(J, "hi")
    svc.handle(J, demo_content.SAMPLE_CALL)                        # own workspace now; its customer is Jamie Fox
    out = said(svc.handle(J, "Research Jordan"))
    assert "Jordan is a demo customer, so I switched you back to the demo" in out
    assert "Customer Intelligence Report · Jordan Lee" in out and "cannot research" not in out
    svc.handle(J, "my workspace")
    own = said(svc.handle(J, "Research Jamie"))
    assert "switched you back" not in own and "Jamie Fox" in own    # their own customer stays in their workspace


def test_an_asi_one_mention_in_front_of_a_command_is_ignored(svc, llm):
    svc.handle(J, "hi")
    me = "@agent1qv4m63uf7ncuwvtmv38ah8f3racegyzklyve0n5mks5uhcxuh6xduydhste"
    for text, head in ((f"{me} Analyze my calls", "## Your calls and meetings"),
                       ("@lango-performance-coach employees", "## Employees"),
                       ("Hey @lango-coach, research Jordan", "## Customer Intelligence Report"),
                       ("@lango-performance-coach Train me for Jordan", "## Practice")):
        assert svc.handle(J, text)[0]["text"].startswith(head), text
    assert svc.working_notice(J, "@lango-coach end") and svc.handle(J, "@lango-coach quit")



def test_people_are_told_they_can_talk_instead_of_typing(svc, llm):
    out = svc.handle(J, "hi")
    assert "tap the microphone" in out[0]["text"] and "I receive your words as text" in out[0]["text"]
    assert "tap the microphone" in said(svc.handle(J, "menu"))
    brief = svc.handle(J, "Train me for Jordan")
    assert "Answer out loud if you can: tap the microphone" in brief[0]["text"]
    assert brief[-1]["card"] == "Your turn: say or type your reply"


def test_help_shows_which_version_is_answering(svc, llm):
    svc.handle(J, "hi")
    assert "*Agent version " in said(svc.handle(J, "help")) and "running since" in said(svc.handle(J, "help"))



def test_every_button_fits_an_asi_one_card(svc, llm):
    seen = []
    for msg in ("hi", "menu", "Analyze my calls", "Research Jordan", "Prepare me for Jordan's meeting",
                "Show my Communication DNA", "Manage my follow-ups", "Create follow-up drafts", "Analyze my week",
                "tasks", "Train me for Jordan", "Compared with what?", "end", "Reset my demo", "Analyze a sample call"):
        for r in svc.handle(J, msg):
            assert len(r["buttons"]) <= 4, msg
            seen += [b["label"] for b in r["buttons"]]
    assert seen and all(len(x) <= 15 for x in seen), [x for x in seen if len(x) > 15]
    assert actions.short_label("Train me for Jordan") == "Train: Jordan"
    assert actions.short_label("Mark T-1a2b done") == "Done T-1A2B"
    assert actions.short_label("🎭 Practice with a customer") == "Role-play"
    assert len(actions.short_label("Research Maximilian Bartholomew")) <= 15
