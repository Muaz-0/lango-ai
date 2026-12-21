# Lango Performance Coach: architecture

One Python package (`coach/`) serves two front doors: the Fetch.ai uAgent (`agent.py`, Agent Chat Protocol, ASI:One)
and the browser workspace (`web.py`, `webui/index.html`). Both call `CoachService.handle(user, text)` and share one
SQLite file.

```
ASI:One / Agentverse mailbox ──> agent.py ─┐
                                           ├──> CoachService.handle ──> intents ──> actions / workflows ──> store
Browser ──> web.py (+ OAuth, uploads) ─────┘          │                     │                │
                                                      └──> engine.plan (model proposes registered tools only)
                                                                            └──> calendar.py (Demo | Google | NotConnected)
```

## How a message is handled

1. **Mentions and greetings are stripped** (`intents.strip_mentions`).
2. **A practice in progress** gets the message as the employee's line.
3. **A waiting approval** is answered first: `confirm A-1B2C`, `yes`, `cancel A-1B2C`, `no`
   (`Workflows.confirm_proposal`).
4. **Compound requests** ("What happened with Jordan and then schedule a follow-up with him tomorrow") are split
   only when every part is a command on its own (`engine.split_compound`). The customer named in an earlier step
   is carried into a later step that says "him", "her" or "them".
5. **Plain patterns** (`intents.RULES`) map a sentence to one action. The same words always do the same thing and
   cost no model call.
6. **Free-form sentences** that match no pattern go to the planner (`engine.plan`): the model may only return steps
   that name a registered tool with its inputs. Unknown tools and steps missing a required input are dropped;
   at most three steps run.
7. **Steps run within limits** (`CoachService._run_steps`): at most `MAX_STEPS = 3`, a 50-second budget, each
   step's success or failure reported ("Done: 2 of 2 steps"), and the run saved as an `action_run` record. A step
   that needs approval stops the run, so nothing later depends on a change that has not been confirmed.

## The action registry (`coach/engine.py`)

Each tool has a name, a one-line summary, an effect (`read`, `write` in Lango, or `external` for another system),
its inputs, the required inputs, and the plain command it runs as. The registry is the only list the planner sees.

| Tool | Effect | Inputs (required in bold) |
|---|---|---|
| brief | read | none |
| meetings | read | customer, when |
| availability | read | when, details |
| schedule | external, previewed | **customer**, when, details |
| reschedule | external, previewed | customer, **when** |
| cancel_meeting | external, previewed | customer |
| prepare, research, drafts, train | write | customer |
| timeline | read | **customer** |
| promises, missed, followups, analyze_calls, dna, week, customers, integrations | read | customer where useful |
| task | write | **details**, customer, when |
| note | write | **customer**, **details** |
| connect_calendar | starts OAuth | none |

The model never runs code, SQL or HTTP requests. Changes to a calendar never run from a plan: they stop at a preview.

## Changes to an outside system: preview, confirm, verify, save

Schedule, move, cancel and disconnect all go through `Workflows._propose`:

1. Read first: the event, the free/busy times, the conflict check.
2. A preview with an approval id (`A-xxxx`) is saved in the workspace state. Nothing has changed yet.
3. Only `confirm A-xxxx` (or `yes`) runs it. An approval expires after 30 minutes and works once.
4. The change is **read back** from the calendar before it is reported (`GoogleCalendar.create/move/cancel`).
5. An `event_ref` record links the event to the customer for the timeline.
6. Creation uses a client-chosen event id derived from the approval, so a retried request finds its own event
   instead of making a second one (Google answers 409).
7. Google is asked to send no invitations (`sendUpdates=none`).

## Calendars (`coach/calendar.py`)

`provider_for(store, workspace)` returns one of three adapters with the same interface (`events`, `get`, `busy`,
`create`, `move`, `cancel`, `upcoming`, `free_slots`, `link_customer`):

- `DemoCalendar`: the simulated meetings of a demo copy (labelled DEMO DATA — SIMULATED). Changes persist in that
  copy only.
- `GoogleCalendar`: the workspace's primary Google Calendar through Calendar API v3, with the workspace's own token.
- `NotConnected`: every call raises "Google Calendar is not connected", so no meeting is ever invented.

An Outlook adapter would implement the same seven methods; nothing above the adapter changes.

## Customer memory

Records per workspace: customers (saved or derived from calls), calls with their analysis, commitments (tasks of
kind `commitment`, with the quote and due date; a promise made again is linked, not duplicated), emails, research
reports, meeting briefs, practices, drafts, notes, event references and action runs. `What happened with Jordan?`
builds the timeline from all of them and separates what you promised, what the customer promised, open questions,
and Lango's suggestions. Names are matched to one customer only; two matches are asked about, never merged.

## The daily brief

`Workflows.act_brief` is the first message. It is built from saved records and the calendar only (no model call):
today's meetings, the next three, overdue and due-today promises, drafts awaiting approval, unanswered customer
questions, meetings without a brief, recent calls, and one recommendation that is always backed by a record (a
meeting with an overdue promise first, then any overdue promise, then a meeting without a brief, then practice).

## Files and audio

- Text transcripts: pasted, uploaded in the browser (`POST /api/upload`), or sent as a chat attachment
  (`ResourceContent`, downloaded from Agentverse storage with the agent's own identity: `coach/attachments.py`).
- Audio: `coach/transcribe.py` (Groq Whisper) only when `GROQ_API_KEY` is set. Whisper does not identify speakers,
  so the result is a draft transcript with `Speaker ?` on each line for the person to label. Without the key the
  answer is exactly: "Audio transcription is not configured. You can still analyze pasted transcripts."

## Security

- Workspaces: the sender's agent address in ASI:One, a random cookie in the browser. Every query is scoped to one.
  A demo copy is a separate workspace (`<sender>::demo`).
- OAuth: single-use connect links (15 minutes), a `state` that works once (10 minutes), PKCE (S256), minimum
  scopes (`calendar.events`, `calendar.freebusy`), both scopes checked after consent, tokens encrypted with Fernet
  (`LANGO_TOKEN_KEY`), refresh on expiry, deletion and a reconnect message when refresh fails, revocation on
  disconnect.
- Secrets live in `.env` (git-ignored). Message content is not logged.
- The agent identity, seed phrase, address, handle and mailbox are not touched by any of this.

## Limits

- One Google calendar per workspace (the primary calendar). No Outlook adapter yet.
- No email sending, ever: drafts only.
- Audio needs a Groq key; speakers are labelled by the person.
- The browser workspace is meant for local use or behind your own sign-in.
