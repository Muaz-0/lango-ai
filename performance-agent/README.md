# Lango AI: Customer Performance & Coaching Agent

![tag:innovationlab](https://img.shields.io/badge/innovationlab-3D8BD3)
![tag:asi1-llm-agent](https://img.shields.io/badge/asi1-3D8BD3)

**Turn a customer call transcript into evidence-based coaching and a practice session for the exact skill that was
missed.** Built for Sales and Customer Service teams. It is a Fetch.ai uAgent that speaks the Agent Chat Protocol
(ASI:One), and it also runs as a local browser app. It is a separate product from the Lango speaking-coach app in the
rest of this repository.

> Example: paste a sales call where the rep answered "How much does it cost?" with a discount. The agent scores the
> call on ten sales criteria with quotes, names the top three coaching priorities, drafts the follow-up email, and
> then plays a new customer so the rep can practise asking before pitching.

## What it does

1. **Analyses a call.** Summary, what the customer needed and objected to, strengths, weaknesses, missed questions,
   responses to rework, recommendations, the top three coaching priorities, a follow-up email draft and a saved
   follow-up task.
2. **Scores on the right rubric.** Sales and Customer Service each have their own ten criteria, scored 1 to 5
   (`coach/rubrics.py`). A score needs evidence from the transcript. Without it the criterion is left unscored.
3. **Checks every quote.** Each quote the model gives is checked against the transcript in code. A quote that is not
   there is removed, and a score, strength or customer statement that depended on it is withheld.
4. **Tracks the employee across calls.** A second call for the same person is saved separately and compared with the
   earlier ones: recurring weaknesses, new ones, improvements, each with the number of calls behind it and a warning
   when the sample is small.
5. **Runs a practice customer.** Built from the employee's own call and their top coaching priority. The customer
   stays in character, gives no feedback during the conversation, shares details only when asked a good question and
   pushes back when the original mistake is repeated. `hint` gives one pointer.
6. **Gives practice feedback.** What improved, what still needs work, where the original mistake came back, a
   comparison with the original call and a next exercise, all quoting the employee's own practice replies.
7. **Keeps records.** Calls, analyses, practices and follow-up tasks are saved and can be reopened at any time.
8. **Shows a manager view.** Individual and team performance, common weaknesses per department, strong examples and
   a coaching plan, counted from saved records with sample sizes. It runs no new AI analysis.

## What it does not do

- It reads **text transcripts only**. No audio, speech-to-text, live calls, voice or emotion analysis.
- It **drafts** emails and **suggests** tasks. It cannot send email or contact customers.
- It has no access to a CRM, inbox, calendar or phone system.
- It does not describe anyone's feelings, confidence or personality. It describes words and actions.
- Each chat account (or browser) is one private workspace. There is no shared team workspace or manager login yet:
  the manager view covers the records in your own workspace.

## Talk to it

| Say | What happens |
|---|---|
| `analyze sales` or `analyze service`, then names and transcript | analyses and saves a call |
| `practice`, `practice 2`, `practice again` | starts a practice on a coaching priority |
| during practice: your reply, `hint`, `end`, `quit` | talk to the customer, get a pointer, finish with feedback, or leave |
| `history`, `call C-1A2B`, `employees`, `employee Alex Chen` | saved calls, one record, one person's development |
| `tasks`, `done T-1A2B`, `reopen T-1A2B`, `task <text>` | follow-up tasks |
| `manager` | team performance and coaching plan |
| `rubric sales`, `rubric service` | the two rubrics |
| `delete call C-1A2B`, `delete all my data` | remove records |

A submission looks like this:

```
analyze sales
Employee: Alex Chen
Customer: Jordan Lee
Transcript:
Customer: We are looking for a way to follow up with new leads faster.
Employee: Absolutely. Our platform has dashboards, automation and analytics.
```

If the department, the employee's name or the speakers are unclear, the agent asks instead of guessing.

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

Both entry points use the same code and the same database file, so either one can be used for a demo.

## Project layout

- `agent.py`: the uAgent with the Chat Protocol handlers and ASI:One cards.
- `web.py`, `webui/index.html`: the browser app (Python standard library server, one HTML file).
- `coach/service.py`: what each message means and which step comes next.
- `coach/analysis.py`: the model calls and the checks applied to every answer.
- `coach/transcript.py`: transcript parsing, speaker roles, quote checking and text counts.
- `coach/rubrics.py`: the Sales and Customer Service rubrics.
- `coach/trends.py`: employee and team trends, counted from saved scores.
- `coach/render.py`: the Markdown the user reads.
- `coach/store.py`: SQLite storage, every query scoped to one workspace.
- `coach/prompts.py`, `coach/llm.py`: the prompts and the model client (ASI:One, or any OpenAI-compatible endpoint).
- `docs/`: test notes. The end-to-end QA report and its screenshots are in `docs/qa/`.

## Privacy

Data is stored in a local SQLite file, separated by workspace (the sender's agent address in ASI:One, a random cookie
in the browser). Message content is never written to the logs. Secrets stay in `.env`, which git ignores. Transcripts
are sent to the configured model provider for analysis. Use fictional data, or data you are permitted to process.
