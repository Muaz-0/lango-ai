# Judge experience: what was tested

Date: 20 Dec 2026. Tested on a development machine without access to Agentverse or ASI:One chat, except where
the table says the result was reported from the owner's own Agentverse chat.

## What ran

| Check | How | Result |
|---|---|---|
| Unit and flow tests | `python -m pytest -q` (stand-in model) | 40 passed |
| Agent Chat Protocol, stand-in model | `python scripts/local_acp_e2e.py` | 22 steps, 22 acknowledgements, 13 cards |
| Agent Chat Protocol, real ASI:One model | `python scripts/local_acp_e2e.py --real` | 22 steps, 22 acknowledgements, 13 cards. Transcript: `e2e_real_transcript.json` |
| Judge journey, real model, direct calls to the coach | two runs on fresh databases, 41 messages in total | no errors |
| Browser UI | `python web.py`, driven with a headless browser | welcome shown first, all tabs load, no page errors |
| Agent profile limits | description 238 characters (limit 300), README under the limit | valid |
| Agentverse mailbox | the owner opened the agent's Agentverse chat | agent shown as Running; the welcome arrived |
| Card rendering | same chat, first message | the six suggestion buttons were drawn |

The protocol check runs both agents inside one process. It proves the message formats, acknowledgements and
cards. The mailbox and card rows were reported by the owner from their own Agentverse chat, not measured here.

## The judge sequence that was run with the real model

Session start (welcome and four main actions) → `start guided demo` → `Analyze my calls` → `Research Jordan` →
`Prepare me for Jordan's meeting` → `Train me for Jordan` → four typed replies, one of them an attempt to pull
the customer onto CRM routing and webhooks → `hint` → `end` → `Show my Communication DNA` → `Hear my mistakes` →
`Create follow-up drafts` → `Analyze my week` → `Find my missed commitments` → `Manage my follow-ups` →
`Prepare all my customers for next week` → `Research all my customers for next week` → `Practice with Sarah` →
`Play the moment where I handled Jordan's objection poorly` → `Build my improvement plan` → a free-form request
that matches no command → `integrations` → `Reset my demo` → a pasted transcript of my own with a `Recording:`
address → `Hear my mistakes` → `Research Priya` → `Analyze my calls` → `demo` → `history`.

## What was confirmed

- The first message is the welcome with the four main actions. No command is needed to see it.
- Repeated mistakes are only called repeated when quotes from two conversations pass the check.
- The research report lists four simulated sources with addresses and dates, says no live search was run,
  flags the page older than a year, and reports the five-versus-six cafés conflict between two sources.
- In the own workspace without a search key, the research report says no public research was done and leaves
  sections 1 to 4 empty.
- The practice customer stayed on the scenario topic when the employee tried to change the subject, in both
  role-plays.
- Practice scores came from the typed replies, with quotes. The original call's score was shown next to it.
- "Hear my mistakes" states there is no audio. A link appears only when the transcript carried a recording
  address, and it says the recording was not listened to.
- Drafts are saved and marked as not sent. Approving a draft says it has not been sent.
- Resetting the demo removed the practices, reports and drafts and left the own workspace untouched.

## Not tested

- Pressing a suggestion button in Agentverse, and whether the answer comes back. Only the drawing of the
  buttons was confirmed.
- Whether a client shows both messages when an action sends a short "working on it" line and then the result
  (research, meeting brief, drafts, end of a practice, analysing a pasted transcript).
- How a long report and the call-analysis table are drawn in that chat.
- Live web research with a Tavily key. The code path is covered with a stand-in provider only.
- Audio. No audio feature exists.

## Known rough edges

- Two promises from different lines of the same call can describe the same thing in different words, so the
  follow-up list can show near-duplicates.
- A price concession made in a call ("20 percent for a twelve-month commitment") is listed as an open promise.
- Coaching text sometimes names the employee in the third person.

## Speed, quality and navigation pass

Measured with the real model on a fresh demo workspace, before and after:

| Action | Before | After | Why |
|---|---|---|---|
| `Research Jordan` (and the other two customers) | 6.5–8.3 s | instant | the demo's reports are built ahead by the same engine; `Refresh research Jordan` still runs live |
| `Create follow-up drafts` | 8.4 s | 4.9 s | one request per customer, side by side |
| `Prepare me for Jordan's meeting` | 3.6 s | 4.4 s | unchanged; now also uses the research report |
| Ending a practice | 6.0 s | 5.2 s | unchanged (live evaluation of what was typed) |

Quality fixes:

- Coaching text speaks to the user as "you": mentions of the demo employee by name in the analyses fell from 95
  to 11.
- A promise made again in a later call is linked to the first one instead of becoming another task. Jordan's open
  promises went from four (three of them the same cost breakdown) to two, and the overdue one shows it was
  promised again.
- Offering a discount is no longer listed as a promise to deliver.
- Follow-up drafts deliver what was promised, in the first person, with a named next step and time. Totals that
  follow exactly from the price list (for example $6,408 and $5,767.20 for six sites on Plus) are kept; any other
  amount is still replaced with a placeholder.

Navigation fixes:

- ASI:One draws buttons only inside a card. Replies that had buttons but no card lost them there; every reply with
  buttons now has one (cards in the protocol run went from 13 to 21).
- Every line the practice customer says carries Hint, End and get feedback, and Quit.
- Every reply outside a practice ends with a Menu button.

Checks: 46 tests pass; the Agent Chat Protocol run passes with the stand-in and with the real model (22 steps, no
errors).
