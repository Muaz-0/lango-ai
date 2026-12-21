# Lango AI: Your AI Coach for Every Customer Conversation

![tag:innovationlab](https://img.shields.io/badge/innovationlab-3D8BD3)
![tag:asi1-llm-agent](https://img.shields.io/badge/asi1-3D8BD3)
![tag:sales](https://img.shields.io/badge/sales-3D8BD3)
![tag:customer-service](https://img.shields.io/badge/customer--service-3D8BD3)
![tag:coaching](https://img.shields.io/badge/coaching-3D8BD3)

**Lango understands your customers, learns from your conversations, researches before your meetings, identifies your
mistakes, trains you to improve, and helps you perform with confidence.** Built for Sales and Customer Service
people. It is a Fetch.ai uAgent that speaks the Agent Chat Protocol (ASI:One), and it also runs as a local browser
app.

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

- **The 60-second path** (each with the @mention): say `hi`, then `Analyze my calls`, `Research Jordan`, `Train me for Jordan`, reply twice
  as you would on the call, `end`, and finally `Analyze a sample call`.

## Try it in one minute

Say `hi`. Lango introduces itself, shows what it can help with, and offers six one-click suggestions (also typed
commands): `Analyze my performance`, `What are my most common mistakes?`, `Build my practice plan`,
`Train me for my next meeting`, `Analyze a sample call` and `See how it works`. You start in a **demo workspace** with
simulated data, so every suggestion works without connecting any account.

The chat is empty until you send the first message: an agent cannot write first. Any first message gets the welcome.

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

`start guided demo` walks through all of it in eight steps. `reset my demo` starts again. `menu` shows the list at
any time.

### The demo workspace

Everything in the demo is **fictional and labelled as simulated**. You are Riley Carter, an account manager at
Tallyfern (a made-up point-of-sale company), with three customers:

- **Jordan Lee**, Sales: comparing prices with a competitor, proposal discussion in two days. Riley offered a
  discount before explaining the value.
- **Sarah Miller**, Customer Service: a delayed order, three contacts, no clear next step.
- **Alex Morgan**, Sales: technical questions, wants a tailored demo.

It holds five time-stamped conversations, eight emails, one upcoming meeting, a product profile, and the promises
Riley made. Each chat sender gets a private copy. Demo records never mix with your own.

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

## What is real, simulated, or not built

- Call analysis, scoring, coaching, practice, evaluation: Real, with the ASI:One model
- Demo customers, conversations, emails, meeting, product, sources: Simulated demo data, labelled as such
- Research in the demo: Real report from **simulated** sources. No web search is run
- Research for your own customers: Live public pages only when `TAVILY_API_KEY` is set. Otherwise the report says no public research was done and contains no company facts
- Hear my mistakes: Shows the exact words and time stamps. **No audio playback.** If you add `Recording: https://...` to a transcript, it links to that address at the right second
- Audio upload and transcription: Not built
- Gmail, Google Calendar, Google Meet, Zoom, phone systems: Not connected. `integrations` shows what each would need
- Reminders: A task in Lango's database. No notification is sent

## All commands

- **Getting around**: `menu`, `help`, `demo`, `start guided demo`, `reset my demo`, `my workspace`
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
- `docs/`: test notes and the QA reports.

## Privacy

Data is stored in a local SQLite file, separated by workspace (the sender's agent address in ASI:One, a random cookie
in the browser). Message content is never written to the logs. Secrets stay in `.env`, which git ignores. Transcripts
are sent to the configured model provider for analysis. Research covers business information only. Use fictional
data, or data you are permitted to process.
