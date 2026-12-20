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
