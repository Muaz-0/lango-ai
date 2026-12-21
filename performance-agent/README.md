# Lango AI: Your AI Coach for Every Customer Conversation

![tag:innovationlab](https://img.shields.io/badge/innovationlab-3D8BD3)
![tag:asi1-llm-agent](https://img.shields.io/badge/asi1-3D8BD3)
![tag:sales](https://img.shields.io/badge/sales-3D8BD3)
![tag:customer-service](https://img.shields.io/badge/customer--service-3D8BD3)
![tag:coaching](https://img.shields.io/badge/coaching-3D8BD3)

**Lango is a business performance assistant for Sales and Customer Service people.** It opens with your day
(meetings, overdue promises, the one thing to do next), prepares and rehearses your next meeting, analyses your
calls, remembers every customer, drafts follow-ups, and books, moves or cancels meetings after you confirm a preview.
It is a Fetch.ai uAgent that speaks the Agent Chat Protocol (ASI:One), and it also runs as a local browser app.

**In one minute:** send `@lango-performance-coach hi` on ASI:One. You get your day in a simulated demo company.
Then `start guided demo` walks through prepare → practise → analyse → promises → follow-up → schedule → what changed.

## Demo

**Try it on ASI:One:** open https://asi1.ai/ai/agent1qv4m63uf7ncuwvtmv38ah8f3racegyzklyve0n5mks5uhcxuh6xduydhste and send `@lango-performance-coach Analyze my calls`, or tap
one of the suggested prompts (they include the mention). **Start every message with `@lango-performance-coach`**:
in ASI:One a message without it goes to ASI:One's own assistant, not to this agent. No account connection is
needed; a demo workspace with simulated customers is ready on the first message. A slow answer is never silent: the
agent says it is still working after 20 seconds.

- **Open it in a new tab:** ASI:One and Agentverse pages cannot be shown inside another site's frame.
- **Demo video** (1 min 50 s, recorded with the real ASI:One model, nothing staged): the preview below plays at
  3x speed; click it for the full video. It shows the welcome, `Analyze my calls`, `Research Jordan`, the meeting
  brief, a practice with Jordan ending in feedback (2/5 in the original call, 3/5 in the practice), and
  `Analyze a sample call`.

  [![Lango Performance Coach demo](https://raw.githubusercontent.com/Muaz-0/lango-ai/b0dd17aac7a86a64b2d9da119ebdf804d2d3c663/performance-agent/docs/demo/lango-coach-demo.gif)](https://github.com/Muaz-0/lango-ai/blob/b0dd17aac7a86a64b2d9da119ebdf804d2d3c663/performance-agent/docs/demo/lango-coach-demo.mp4)

- **The 60-second path** (each with the @mention): `hi`, `Prepare me for Jordan's meeting`, `Train me for Jordan`
  (reply twice, then `end`), `What did I promise Jordan?`, `Schedule a meeting with Jordan next week` (pick a slot,
  then confirm), `What happened with Jordan?`.
- The video was recorded before the daily brief and the calendar actions were added; everything it shows still works.

## Try it in one minute

Say `hi`. The first answer is **your day**: today's meetings, the next ones (with open promises and whether a brief
exists), what needs attention (overdue promises, drafts, unanswered customer questions), recent calls, and one
recommended next step backed by a record. Four buttons do the obvious next things. You start in a **demo workspace**
labelled DEMO DATA — SIMULATED, so everything works without connecting any account.

Things to say (natural language works; these are examples):

- `Show my meetings this week` · `When am I free tomorrow?`
- `Schedule a meeting with Jordan next Tuesday afternoon` · `Move my meeting with Alex to Friday at 2 PM` ·
  `Cancel my meeting with Sarah`: each shows a preview, changes nothing until you confirm, then reads the result
  back from the calendar.
- `Prepare me for my next meeting` · `Train me for Jordan`
- `What happened with Jordan?` · `What did I promise Jordan?` · `What are we waiting for from Jordan?`
- `Note for Jordan: prefers calls after 2 PM` · `Add a task: send Alex the StockRoot guide by Friday`
- Two things at once: `Prepare me for Sarah and tell me what she's still waiting on`

The chat is empty until you send the first message: an agent cannot write first. Any first message gets your day.

🎙️ **You can talk instead of typing.** Tap the microphone in the ASI:One message box and say your message; the agent
receives your words as text. It is especially useful in a practice: answer the simulated customer out loud, as you
would on the real call.

Lango coaches customer conversations. It does not run job-interview practice or teach general English, and it says
so when asked.

### Try your own call, or this sample

Send `Analyze a sample call` to see a full analysis of the call below, or `sample` to get it in the chat to copy.
Your own calls use the same format: the first line names the department, `Employee:` and `Customer:` name the people,
and each line after `Transcript:` is one turn. Time stamps are optional. Your calls are saved in your own workspace,
never in the demo.

```
analyze sales
Employee: Alex Reed
Customer: Jamie Fox
Transcript:
[00:02] Alex: Hi Jamie, thanks for making time. Did you get a chance to look at the proposal?
[00:08] Jamie: I did. My main question is whether it fits our workflow. Our reps live in the CRM all day.
[00:16] Alex: Totally. And honestly, if you sign this week I can do 20 percent off.
[00:22] Jamie: That's nice, but it doesn't answer my question. Will my team have to switch screens?
[00:30] Alex: It's really easy to use. Most teams love it.
[00:35] Jamie: Okay. Who else uses it with a setup like ours?
[00:41] Alex: Lots of companies. I can send you some case studies.
[00:46] Jamie: Fine. Send them and I'll talk to my manager.
[00:50] Alex: Great, I'll send them over. Can we get this signed by Friday?
```

The main actions, by name:

- `Analyze my calls`: Your repeated mistakes across five saved calls and meetings, in your own quoted words
- `Research Jordan`: A Customer Intelligence Report with dated sources, each statement checked against its source
- `Prepare me for Jordan's meeting`: A one-page brief: open promises, what not to repeat, what to ask, show and say
- `Train me for Jordan`: Lango plays Jordan. Reply a few times, type `end`, and get an evaluation of what you said

More actions: `Analyze my week`, `Hear my mistakes`, `Show my Communication DNA`, `Find my missed commitments`,
`Manage my follow-ups`, `Create follow-up drafts`, `Prepare all my customers for next week`.

`start guided demo` walks through it in eight steps (about three minutes): your day, the meeting brief, a practice,
your repeated mistakes, the promises on both sides, a follow-up draft, booking the next meeting in the simulated
calendar, and the customer's timeline with everything that changed. `reset my demo` starts again. `menu` shows the
list at any time.

### The demo workspace

Everything in the demo is **fictional and labelled as simulated**. You are Riley Carter, an account manager at
Tallyfern (a made-up point-of-sale company), with three customers:

- **Jordan Lee**, Sales: comparing prices with a competitor, proposal discussion in two days. Riley offered a
  discount before explaining the value.
- **Sarah Miller**, Customer Service: a delayed order, three contacts, no clear next step.
- **Alex Morgan**, Sales: technical questions, wants a tailored demo.

It holds five time-stamped conversations, eight emails, a simulated calendar (three past and three upcoming meetings,
one of them today), a product profile, and the promises Riley made. Scheduling, moving and cancelling work on the
simulated calendar after your confirmation and change only your copy. Each chat sender gets a private copy. Demo records never mix with your own.

The scores for the five demo conversations were **produced by Lango's real analysis engine** and saved
(`coach/demo_seed.json`, rebuilt with `scripts/build_demo_seed.py`), so the demo opens instantly. Research, meeting
briefs, practice customers, evaluations and drafts are generated live when you ask.

## Use your own conversations

Paste a transcript at any time. It is saved in **your own workspace**, separate from the demo:

```
analyze sales
Employee: Alex Chen
Customer: Jordan Lee
Transcript:
[00:05] Customer: We are looking for a way to follow up with new leads faster.
[00:11] Employee: Absolutely. Our platform has dashboards, automation and analytics.
```

Use `analyze service` for a Customer Service call. Time stamps are optional. Every action above then works on your
own records. `product: <description>` tells Lango what you sell. `demo` and `my workspace` switch between the two.

If the department, the employee's name or the speakers are unclear, Lango asks instead of guessing.

## How Lango stays honest

- **Every quote is checked in code.** A quote the model gives that is not in the transcript, the email or the
  source is removed, together with the score or statement that depended on it.
- **A pattern needs two conversations.** Something found in one conversation is listed as "seen once", never as a
  recurring weakness.
- **Research separates three things:** ✅ facts found in a source, 🗣 what the customer said, 💡 Lango's hypotheses
  and recommendations. A hypothesis is never shown as a confirmed problem.
- **Product claims come only from the product profile.** A capability that is not in the profile is dropped.
- **Practice stays on the skill.** A pricing practice challenges price, competitor comparison, value and
  negotiation. It does not drift into unrelated topics.
- **Practice scores are not improvement claims.** The evaluation quotes what you typed, and says that a simulated
  customer is not proof of improvement with real ones.
- **Nothing is sent.** Follow-ups are saved as drafts and tasks. `approve D-XXXX` marks a draft as approved and
  says plainly that it was not sent.

## What is real, simulated, or not connected

- Call analysis, scoring, coaching, practice, evaluation, meeting briefs, the action planner: **Real**, with the ASI:One model
- Daily brief, meetings, availability, timeline, promises, notes, tasks: **Real**, computed from saved records and the calendar (no model call, instant)
- Demo customers, conversations, emails, calendar, product, sources: **Simulated** demo data, labelled DEMO DATA — SIMULATED
- Google Calendar: **Real when connected** (`connect calendar` in your own workspace, see [docs/CALENDAR_SETUP.md](docs/CALENDAR_SETUP.md)). Otherwise: "Google Calendar is not connected." and no meeting is invented
- Call recordings: **Real when `GROQ_API_KEY` is set**. Send the recording in the chat: it is transcribed (Groq Whisper), the model works out who is the employee and who the customer (or asks you when it cannot tell), the call is scored, and the PDF report comes back. Otherwise: "Audio transcription is not configured. You can still analyze pasted transcripts."
- Transcript files: `.txt` upload in the browser, or a text file attached in chat
- Research for your own customers: live public pages only when `TAVILY_API_KEY` is set
- Gmail: **Real when connected** (`connect email`, same Google sign-in as the calendar): read a customer's emails, send a follow-up only after you confirm a preview; verified as sent. The demo has a simulated inbox
- PDF reports: a Lango-branded call report after every analysis and `send my performance report`, with a picture of page 1 for chats that show images
- Reminders: a task in Lango's database. No notification is sent
- Meet, Zoom, phone systems: not connected. `integrations` shows what is connected for your workspace

## All commands

- **Getting around**: `my day`, `menu`, `help`, `demo`, `start guided demo`, `reset my demo`, `my workspace`
- **Calendar**: `Show my meetings this week`, `Show my past meetings`, `When am I free tomorrow?`, `Schedule a meeting with Jordan next Tuesday afternoon`, `Move my meeting with Alex to Friday at 2 PM`, `Cancel my meeting with Sarah`, `confirm A-1B2C`, `connect calendar`, `disconnect calendar`, `timezone Europe/London`
- **Customer memory**: `What happened with Jordan?`, `What did I promise Jordan?`, `What are we waiting for from Jordan?`, `Note for Jordan: …`, `Add a task: …`
- **Email and reports**: `check my emails with Jordan`, `send the follow-up to Jordan`, `email for Jordan: name@company.com`, `connect email`, `send my performance report`
- **Short by default**: every main answer is a few lines; `… in full` (or the **Full** button) shows the complete version
- **Patterns across conversations**: `Analyze my calls`, `Analyze my previous calls with Jordan`, `What mistakes did I make with Sarah?`
- **Customer Intelligence Report**: `Research Jordan`, `Research all my customers for next week`, `refresh research Jordan`
- **Meeting brief**: `Prepare me for Jordan's meeting`, `Prepare all my meetings this week`
- **Practice with a simulated customer**: `Train me for Jordan`, `Practice handling a price objection`, `Practice my biggest weakness`, `practice again`
- **Talk, get one pointer, finish with feedback, or leave**: during practice: your reply, `hint`, `end`, `quit`
- **Your profile**: `Hear my mistakes`, `Show my Communication DNA`, `Show my progress`, `Build my improvement plan`
- **Follow-up**: `Manage my follow-ups`, `Find my missed commitments`, `Create follow-up drafts`, `approve D-1A2B`, `done T-1A2B`
- **Overview**: `Analyze my week`, `Prepare all my customers for next week`, `customers`, `product`, `integrations`
- **Records, team view, rubrics**: `history`, `call C-1A2B`, `employees`, `manager`, `rubric sales`, `rubric service`, `tasks`
- **Remove your own records**: `delete call C-1A2B`, `delete all my data`

## Run it

Non-programmers: follow **[START_HERE.md](START_HERE.md)**. Developers:

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env    # then add ASI1_API_KEY and AGENT_SEED_PHRASE
python web.py           # browser app at http://localhost:8080
python agent.py         # ASI:One agent: prints the agent address and an Agentverse inspector link
pytest -q               # mock tests, no network or key needed
```

Both entry points use the same code and the same database file.

## Project layout

- `agent.py`: the uAgent with the Chat Protocol handlers and ASI:One cards.
- `web.py`, `webui/index.html`: the browser app (Python standard library server, one HTML file).
- `coach/service.py`: workspaces, what each message means and which step comes next.
- `coach/engine.py`: the action registry, the planner (the model may only propose registered tools) and multi-step runs.
- `coach/workflows.py`: the daily brief, meetings with preview → confirm → verify, timeline, promises, notes, tasks.
- `coach/calendar.py`, `coach/oauth.py`, `coach/when.py`: calendar adapters (demo, Google, not connected), Google sign-in with encrypted tokens, dates and times.
- `coach/transcribe.py`, `coach/attachments.py`: audio transcription (optional) and files sent in chat.
- `coach/actions.py`, `coach/intents.py`: the main actions and how a sentence is matched to one.
- `coach/analysis.py`: call analysis, practice customers, evaluation, and the checks applied to every model answer.
- `coach/insights.py`: patterns across conversations, Communication DNA, weak moments, meeting brief, drafts, week.
- `coach/research.py`: source gathering, the report, and the checks on facts, customer statements and product fit.
- `coach/customers.py`: customers, their history, promises and due dates.
- `coach/demo.py`, `coach/demo_content.py`, `coach/demo_seed.json`: the demo workspace.
- `coach/integrations.py`: what is really connected.
- `coach/transcript.py`, `coach/rubrics.py`, `coach/trends.py`: parsing and quote checking, rubrics, counted trends.
- `coach/render.py`, `coach/views.py`: the Markdown the user reads.
- `coach/store.py`: SQLite storage, every query scoped to one workspace.
- `coach/prompts.py`, `coach/llm.py`: the prompts and the model client (ASI:One, or any OpenAI-compatible endpoint).
- `docs/`: [architecture](docs/ARCHITECTURE.md), [calendar setup](docs/CALENDAR_SETUP.md), [transcription setup](docs/TRANSCRIPTION_SETUP.md), [V5 QA report](docs/QA_V5.md), earlier test notes.

## Privacy

Data is stored in a local SQLite file, separated by workspace (the sender's agent address in ASI:One, a random cookie
in the browser). Message content is never written to the logs. Secrets stay in `.env`, which git ignores. Transcripts
are sent to the configured model provider for analysis. Research covers business information only. Use fictional
data, or data you are permitted to process.
