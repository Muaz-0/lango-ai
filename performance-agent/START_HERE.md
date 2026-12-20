# Start here (Mac, no programming needed)

This guide gets the Lango Customer Performance & Coaching Agent running on your Mac, first in your browser and then
on ASI:One. It takes about 20 minutes. You will copy and paste a few commands into the **Terminal** app.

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

Open <http://localhost:8080>. Click **Analyse a call**, choose Sales or Customer Service, enter the names, paste a
transcript and press **Analyse call**. Then try **Practise priority 1**, and the **Call history** and **Manager
view** tabs. To stop it, press `Ctrl + C` in Terminal.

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
   **Chat with agent** button on its Agentverse page. Send `help`.

Keep the Terminal window open while people use the agent. When you close it, the agent goes offline.

## If something goes wrong

- **"No model key is set"**: step 3 was skipped, or `.env` is not in the `performance-agent` folder.
- **"The model rejected the API key (401)"**: the key was pasted incorrectly. Create a new one and paste it again.
- **The address changes every time**: `AGENT_SEED_PHRASE` is empty.
- **Port already in use**: change `WEB_PORT` or `AGENT_PORT` in `.env`.
