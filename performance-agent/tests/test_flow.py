"""Mock end-to-end flows through CoachService: the four workflows of the QA brief, with a stand-in model."""
import re

from conftest import full, SALES_1, SALES_2, SERVICE_1, said

U = "user-a"


def call_id(text):
    return re.search(r"Call (C-[0-9A-F]{4})", text).group(1)


def test_sales_analysis_is_complete_and_evidence_checked(svc, llm):
    out = svc.handle(U, SALES_1)
    assert len(out) == 1 and [f["mime"] for f in out[0]["files"]] == ["image/png", "application/pdf"]
    assert out[0]["files"][1]["data"].startswith(b"%PDF") and len(out[0]["text"]) < 1200   # short, report attached
    text = full(svc, U, out)
    assert sorted(llm.calls) == [
        "COACH THE EMPLOYEE", "EXTRACT COMMITMENTS", "REVIEW THE CALL", "SCORE THE CALL"]
    assert "Sales rubric" in text and "Discovery" in text and "Negotiation and pricing" in text
    assert "Ownership and responsibility" not in text                      # no Customer Service criteria
    assert "This sentence is not in the call" not in text                   # invented quote removed
    assert "score was withheld" in text                                     # and its score withheld
    assert "Insufficient evidence. The transcript does not show this." in text
    assert "Nothing to quote: The employee never did this." in text         # absence evidence is allowed
    assert "pony" not in text and "Invented strength" not in text           # invented customer need / strength dropped
    assert "No strength could be tied to a transcript line" in text
    assert "nervous" not in text                                            # state-of-mind claim removed
    assert "Not confirmed. The transcript does not show" in text            # 'resolved' without a line is refused
    assert "We guarantee results" not in text
    assert "Top 3 coaching priorities" in text and text.count("**Drill:**") == 3   # filled up to three
    assert "Email draft (not sent)" in text and "Nothing has been sent" in text
    assert re.search(r"T-[0-9A-F]{4}", text) and "within 24 hours" in text
    assert "(Employee, line 2)" in text and "(Customer, line 1)" in text
    assert "asked 0 questions in 4 turns" in text
    assert "Compared with earlier calls" not in text


def test_second_call_builds_a_trend_with_sample_size(svc, llm):
    first = call_id(full(svc, U, SALES_1))
    text = full(svc, U, SALES_2)
    second = call_id(text)
    assert second != first and "call 2 on record for Alex Chen" in text
    assert "Compared with earlier calls · 2 calls on record" in text
    assert "Based on only 2 calls" in text and "early signals" in text
    assert f"(1/5 in the call before); low (2 or under) in 2 of 2 scored calls ({first}, {second})" in text
    assert "Pitched again without asking." in text and f"Before: “Absolutely. Our platform has dashboards" in text
    assert f"({first}, Employee, line 2)" in text
    assert "<previous_call" in llm.users[llm.calls.index("COACH THE EMPLOYEE", 4)]
    prof = full(svc, U, "employee alex")
    assert "Alex Chen · Sales · 2 calls on record" in prof and "Recurring weaknesses:" in prof
    assert first in prof and second in prof


def test_new_versus_recurring_weakness(svc, llm):
    llm.low_keys = {"discovery"}
    svc.handle(U, SALES_1)
    llm.low_keys = {"discovery", "next_steps"}
    text = full(svc, U, SALES_2)
    rec = text.split("**Recurring weaknesses**")[1].split("**New in this call**")[0]
    new = text.split("**New in this call**")[1].split("**Improved")[0]
    assert "Discovery" in rec and "Next steps" not in rec
    assert "Next steps and closing" in new and "Discovery" not in new
    assert "Lower than the call before" in text and "3/5 in the call before (still low)" in text


def test_service_uses_its_own_rubric_and_never_claims_resolution(svc, llm):
    text = full(svc, U, SERVICE_1)
    assert "Customer Service rubric" in text
    for label in ("Acknowledging customer concerns", "Ownership and responsibility", "De-escalation",
                  "Appropriate escalation", "Resolution quality and next steps", "Accuracy of information"):
        assert label in text
    for label in ("Discovery", "Qualification", "Negotiation and pricing", "Objection handling"):
        assert label not in text
    assert "does not show that the issue was resolved" in text
    assert "Taking ownership" in text and "Pricing conversation" not in text
    rubric_tasks = [x for x, task in zip(llm.systems, llm.calls) if task != "EXTRACT COMMITMENTS"]
    assert len(rubric_tasks) == 3 and all("Customer Service" in x for x in rubric_tasks) and "ownership" in llm.users[0]
    assert "pricing" not in llm.users[0] and "discovery" not in llm.users[0]


def test_practice_is_personal_in_character_and_linked(svc, llm):
    cid = call_id(full(svc, U, SALES_1))
    out = svc.handle(U, "practice")
    brief, opening = out[0]["text"], out[1]["text"]
    assert f"based on call {cid}" in brief and "discovery" in brief.lower() and len(brief) < 600
    assert "No questions were asked." in brief
    assert "Asks an open question first" not in brief          # the ideal behaviour is not revealed up front
    assert opening.startswith("**Priya Nair:** Hi, I have a few minutes")
    assert "Absolutely. Our platform has dashboards" in llm.users[-1]    # scenario built from the real call
    out = svc.handle(U, "Before I show anything, what happens today when a new lead comes in?")
    assert len(out) == 1 and out[0]["text"].startswith("**Priya Nair:** Okay. You said: Before I show anything")
    assert "Hint" not in out[0]["text"] and "score" not in out[0]["text"].lower()
    sys = llm.systems[-1]
    assert "Never coach" in sys and "Budget is approved" in sys and "Discovery" in sys
    hint = svc.handle(U, "hint")[0]["text"]
    assert "not part of the conversation" in hint and "Ask what happens today" in hint
    assert "practice" in svc.handle(U, "history")[0]["text"].lower()       # menu words do not leak into the call
    svc.handle(U, "Understood. Shall I send you some information?")
    fb = full(svc, U, "end")
    assert "1/5 in the original call → 4/5 in this practice" in fb
    assert "What improved" in fb and "Opened with a question" in fb and "In the original call: “Absolutely." in fb and "(practice line 2)" in fb
    assert "I never said this" not in fb and "Invented" not in fb
    assert "What still needs work" in fb and "Shall we book Tuesday?" in fb
    assert "✅ Asks an open question first" in fb and "❌ Agrees a next step" in fb   # 'met' without a quote is not met
    assert "Next exercise" in fb and "Close with a date" in fb and "1 hint used" in fb
    rec = full(svc, U, f"call {cid}")
    assert "Practice linked to this call" in rec and "1/5 in the call → 4/5 in practice" in rec
    assert "practice exercise" in rec and "Transcript as submitted" in rec and "Saved record" in rec
    pid = re.search(r"P-[0-9A-F]{4}", fb).group(0)
    n = len(llm.calls)
    saved = full(svc, U, f"practice {pid}")
    assert "Practice conversation" in saved and "Before I show anything, what happens today" in saved
    assert "Priya Nair:" in saved and "What still needs work" in saved and "Hints asked for" in saved
    assert len(llm.calls) == n                                             # reopening a practice calls no model
    again = svc.handle(U, "practice again")
    assert "attempt 2 · difficulty 2 of 3" in again[0]["text"]             # harder after a good first practice


def test_history_tasks_and_manager_use_saved_records_only(svc, llm):
    svc.handle(U, SALES_1), svc.handle(U, SALES_2), svc.handle(U, SERVICE_1)
    n = len(llm.calls)
    hist = full(svc, U, "history")
    assert "3 calls saved" in hist and hist.count("| Sales |") == 2 and hist.count("| Customer Service |") == 1
    tasks = full(svc, U, "tasks")
    assert "6 open, 0 done" in tasks and tasks.count("(commitment, open)") == 3   # next steps + promises made
    tid = re.search(r"T-[0-9A-F]{4}", tasks).group(0)
    assert "1 done" in full(svc, U, f"done {tid}") and "5 open, 1 done" in full(svc, U, "tasks")
    mgr = full(svc, U, "manager")
    assert "Built from **3 saved calls** (2 Sales, 1 Customer Service) by 2 employees" in mgr
    assert "No new AI analysis was run" in mgr and "cannot represent a team or a company" in mgr
    assert "Most common weaknesses in Sales" in mgr and "scored 2 or under in 2 of 2 scored calls" in mgr
    assert "Most common weaknesses in Customer Service" in mgr and "Team coaching plan" in mgr
    assert "No criterion scored 4 or more in 2 calls on record" in mgr and "nobody to compare with yet" in mgr
    assert "Taylor" in mgr and "Alex Chen" in mgr
    assert "named a top-3 priority in 2 call analyses" in mgr
    assert len(llm.calls) == n                                              # none of these views called the model


def test_workspaces_are_isolated(svc):
    cid = call_id(full(svc, "user-a", SALES_1))
    theirs = full(svc, "user-b", "history")                  # a new sender starts in their own demo copy
    assert cid not in theirs and "Alex Chen" not in theirs and "Riley Carter" in theirs
    svc.handle("user-b", "my workspace")
    assert "No calls are saved" in full(svc, "user-b", "history")
    assert "There is no call" in full(svc, "user-b", f"call {cid}")
    assert "nothing to report" in full(svc, "user-b", "manager")
    assert "No employee matching" in full(svc, "user-b", "employee alex chen")
    assert "no saved call" in full(svc, "user-b", "practice").lower()
