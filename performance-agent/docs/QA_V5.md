# V5 QA report

Date: 21 Dec 2026. Branch `claude/fervent-franklin-whnrud`. Run on a development machine with the ASI:One model
reachable; Google and Groq were exercised against fake servers in the tests (no real Google account or Groq key was
available here). The live agent was not started from this machine, so that only one copy of its identity runs.

## Automated tests

`python -m pytest -q` → **81 passed** (stand-in model, no network). New in V5: `tests/test_v5.py` (18 tests),
`tests/test_files.py` (5 tests); `tests/test_judge.py` updated for the daily brief, the guided journey and the
integrations registry.

## The 12 acceptance areas

| # | Area | Covered by | Result |
|---|---|---|---|
| 1 | First experience | `test_first_message_is_the_daily_business_brief`: sections in order, today's meeting, overdue promise, recommendation backed by a meeting and a promise, ≤4 buttons of ≤15 characters, no dead button, mention and voice tips, no model call | pass |
| 2 | Meeting prep | `test_meeting_prep_uses_the_real_calendar_event` (Google event drives "my next meeting"); existing brief tests (promises, research, quotes) | pass |
| 3 | Meeting creation | `test_schedule_previews_then_creates_verifies_and_saves` (free slots → preview → nothing changed → confirm → verified → event_ref saved → a second confirm does nothing); `test_schedule_refuses_a_busy_time_and_offers_free_ones`; Google: free/busy conflict, idempotent create (409), `sendUpdates=none` | pass |
| 4 | Rescheduling and cancelling | `test_move_and_cancel_need_confirmation_and_are_verified`, `test_ambiguous_meeting_asks_which_one`, `test_an_approval_expires`, Google move/cancel read back | pass |
| 5 | Call analysis | existing analysis tests (quotes checked, patterns need two calls); files: `test_chat_attachments`, `test_browser_upload`; audio: `test_groq_whisper_adapter_makes_a_draft_to_label`, `test_audio_is_refused_honestly_without_a_key` | pass |
| 6 | Meeting → call → follow-up | after a pasted call: "What changed in your records" (new vs repeated promises, customer promises, open questions), buttons for draft and next meeting; repeated promises linked not duplicated (`test_own_calls_get_promises_saved_as_tasks…`) | pass |
| 7 | Customer memory | `test_customer_memory_timeline_promises_notes_and_tasks` (only Jordan's records, both directions of promises, note and task saved and shown) | pass |
| 8 | Personalised practice | `Train me for Jordan` / `Train me for my next meeting` tests (customer from the calendar's next meeting) | pass |
| 9 | Dynamic demo | `test_guided_demo_walks_through_every_main_action`: 8 steps; the meeting booked in step 7 appears on the timeline in step 8 | pass |
| 10 | Integration truthfulness | `test_own_workspace_never_invents_meetings` ("Google Calendar is not connected." and the exact missing settings), integrations rows, exact transcription message | pass |
| 11 | Security | `test_oauth_tokens_are_encrypted_per_workspace` (tokens not readable in the database, other workspace not connected, forged state refused), single-use link and state, PKCE S256, minimum scopes, `test_demo_changes_never_reach_the_own_workspace`, planner cannot use unregistered tools (`test_the_planner_can_only_use_registered_tools`), plan never schedules without a preview | pass |
| 12 | Performance | timings below | measured |

## Timings with the real ASI:One model

Direct calls to the service on a fresh database (one run, this machine):

| Message | Time | Model calls |
|---|---|---|
| `hi` (daily brief) | 0.04 s | 0 |
| `Show my meetings this week` | 0.01 s | 0 |
| `When am I free tomorrow?` | < 0.01 s | 0 |
| `Schedule a meeting with Jordan tomorrow afternoon` → slot → `confirm` | < 0.01 s each | 0 |
| `What happened with Jordan?` / `What did I promise Jordan?` | < 0.01 s | 0 |
| `Prepare me for Jordan's meeting` | 5.8 s | 1 |
| free-form: "get me ready for my chat with sarah later and also tell me what she's still waiting on" | 7.8 s | 2 (plan + brief), 2 steps run |
| `Analyze a sample call` | 7.2 s | 3 |

Over ASI:One, add the mailbox delivery time (1.4–3.5 s measured earlier). A reply that takes longer than 20 s is
preceded by "⏳ Still working on it".

## Other checks

- `npx expo lint` and `npx tsc --noEmit` at the repository root: exit 0 (the mobile app is unchanged).
- Browser workspace driven with a headless browser at 1280×900 and 390×844: all tabs load, no page errors.

## Not tested here

- A real Google account (needs the OAuth client in `.env`; see `docs/CALENDAR_SETUP.md`).
- Real Groq transcription (no key here).
- A file attached in ASI:One: the download uses Agentverse storage with the agent's identity and can only be
  checked on the running agent.
- `scripts/local_acp_e2e.py` was not re-run, because importing the agent on this machine could register a second
  agent on the Agentverse account.
