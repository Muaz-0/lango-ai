# Start here (Mac, no programming needed)

This guide gets Lango AI, your AI Coach for Every Customer Conversation, running on your Mac, first in your browser
and then on ASI:One. It takes about 20 minutes. You will copy and paste a few commands into the **Terminal** app.

## What you need

- A Mac with internet access.
- An **ASI:One account** at <https://asi1.ai>, to get an API key.
- An **Agentverse account** at <https://agentverse.ai> (free sign-up), so ASI:One can find your agent. Only needed
  for step 6.

## Step 1: Open Terminal and check Python

Press `⌘ + Space`, type **Terminal**, then press Enter. Paste this and press Enter:

```bash
python3 --version
```

If it shows `Python 3.10` or newer, continue. If not, install Python from <https://www.python.org/downloads/>, then
close and reopen Terminal.

## Step 2: Get the project and install it

The agent lives in the `performance-agent` folder of the `lango-ai` repository. Go into that folder (change the path
if your copy is somewhere else):

```bash
cd ~/lango-ai/performance-agent
```

```bash
python3 -m venv .venv
```

```bash
source .venv/bin/activate
```

```bash
pip install -r requirements.txt
```

The last command takes a minute or two.

## Step 3: Add your keys

1. Copy the example settings file:

   ```bash
   cp .env.example .env
   ```

2. Open it:

   ```bash
   open -e .env
   ```

3. After `ASI1_API_KEY=`, paste your key. Find it on asi1.ai under your profile, **API keys**, create key.
4. After `AGENT_SEED_PHRASE=`, type a long private sentence that only you know. It keeps your agent's address the
   same every time. **Never share it.** Use a different sentence from the one for your other agent.
5. Save (`⌘ + S`) and close.

The `.env` file stays on your Mac. It is never uploaded to GitHub.

## Step 4: Check that everything works (optional, 10 seconds)

```bash
python -m pytest -q
```

You should see `passed`. These checks do not use your key.

## Step 5: Use it in your browser

```bash
python web.py
```

Open <http://localhost:8080>. Lango greets you and shows its main actions. The **demo workspace** is ready, so
nothing needs to be connected. Type these one after another:

1. `Analyze my calls`
2. `Research Jordan`
3. `Prepare me for Jordan's meeting`
4. `Train me for Jordan` (answer the customer two or three times, then type `end`)
5. `Show my Communication DNA`
6. `Hear my mistakes`
7. `Create follow-up drafts`
8. `Analyze my week`

Or type `start guided demo` and Lango tells you the next step each time. `reset my demo` starts again.

To use a real call instead, click **Analyse a call**, choose Sales or Customer Service, enter the names, paste a
transcript and press **Analyse call**. It is saved in your own workspace, separate from the demo. To stop the app,
press `Ctrl + C` in Terminal.

## Step 6: Put it on ASI:One

1. Start the agent (in a second Terminal window if the browser app is still running; repeat the `cd` and
   `source .venv/bin/activate` lines first):

   ```bash
   python agent.py
   ```

2. Terminal prints the agent's address (it starts with `agent1q`) and an **Agent inspector** link. Open the link in
   your browser.
3. In the inspector, click **Connect**, choose **Mailbox** and finish the steps. This links the agent to your
   Agentverse account.
4. In Agentverse, open the agent's page and check that the README and the chat protocol are shown.
5. Open <https://asi1.ai>, start a chat and mention the agent with `@` and its name or address, or use the
   **Chat with agent** button on its Agentverse page. Send `hi`. Lango replies with its welcome and the four main
   actions. Then try `Analyze my calls`.

Keep the Terminal window open while people use the agent. When you close it, the agent goes offline.

## A public demo page that can be embedded

Agentverse pages refuse to be shown inside another site (`X-Frame-Options: DENY`), so a hackathon page that embeds
the Agentverse link shows a broken page. `performance-agent/site/` is a small standalone page that can be embedded:
it explains the agent, lists the suggested prompts and a sample call, and opens the chat in a new tab.

Publish it as its **own** Vercel project, so it never touches the Lango app's site:

1. In Vercel, **Add New, Project**, and import this same GitHub repository.
2. **Root Directory**: `performance-agent/site`. **Framework Preset**: Other. No build command.
3. Deploy. Use the address Vercel gives it (for example `https://lango-coach-agent.vercel.app`) as the demo URL.
4. Until this folder is on the default branch, set the project's production branch (Settings, Git) to the branch
   that has it.

## Keep it answering

People can reach the agent **only while it is running on your computer**. If the program stops, the Mac sleeps or
the lid closes, every message waits and nobody gets an answer: from outside it looks like a broken link.

Start it with the launcher instead of `python agent.py`. It keeps the Mac from idle-sleeping and restarts the agent
if it ever stops:

```bash
cd performance-agent && ./scripts/run_forever.sh
```

- Keep the Mac on power and the lid open while people may use it. Closing a MacBook's lid still puts it to sleep.
- Ctrl+C stops it for good. Each start and stop is written to `agent-runs.log`, so you can see if it went down.
- Share the page the agent prints at startup (`Public page to share: ...`), not the `/playground/chat` page: that
  one is your own test window and other people cannot use it.

## Optional: research real companies

In the demo, research uses simulated sources and says so. To research the real companies of your own customers, add
a search key: create one at <https://tavily.com>, open `.env` again and add a line `TAVILY_API_KEY=` followed by the
key. Without it, Lango does no web research for your own customers and tells you so. It never makes up company
facts.

## If something goes wrong

- **"No model key is set"**: step 3 was skipped, or `.env` is not in the `performance-agent` folder.
- **"The model rejected the API key (401)"**: the key was pasted incorrectly. Create a new one and paste it again.
- **The address changes every time**: `AGENT_SEED_PHRASE` is empty.
- **Port already in use**: change `WEB_PORT` or `AGENT_PORT` in `.env`.
- **`Failed to retrieve messages: 401 {"detail":"Could not validate credentials"}`**: the mailbox does not use a
  stored token. Each poll is signed by the agent with a time window taken from this computer's clock, and Agentverse
  refuses a window that is more than 60 seconds off its own clock. A clock that is off gives bursts of 401 roughly
  every 16 minutes while messages still get through in between. The agent now signs on Agentverse's time and prints
  `Mailbox clock check: ...` at startup with how far off this computer is. Also turn on automatic date and time
  (System Settings, General, Date & Time). To check the mailbox for real, with nothing secret printed:
  `python scripts/check_mailbox.py` (add `--send` to deliver one test message; stop the agent first to see it wait).
- **"I do not have enough funds to register on Almanac contract"** and **"Ledger unavailable"**: harmless here.
  They are about the optional on-chain Almanac contract, which costs FET. Agentverse and ASI:One find the agent
  through the free Almanac API registration (`Registration on Almanac API successful`) and the mailbox. Do not
  fund the wallet for the demo.
