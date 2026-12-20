"""LOCAL end-to-end check over the real Agent Chat Protocol: a client uAgent talks to the coach inside a uAgents
Bureau (in-process message routing, no Agentverse, no internet). The model is FakeLLM unless --real is given.

    python scripts/local_acp_e2e.py          # stand-in model
    python scripts/local_acp_e2e.py --real   # real model (needs ASI1_API_KEY in .env)
"""
import json
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
REAL = "--real" in sys.argv
os.environ["COACH_DB_PATH"] = str(Path(tempfile.mkdtemp()) / "e2e.db")
os.environ.setdefault("AGENT_SEED_PHRASE", "local e2e seed phrase for the lango performance coach")

from uagents import Agent, Bureau, Context  # noqa: E402
from uagents_core.contrib.protocols.chat import (  # noqa: E402
    ChatAcknowledgement, ChatMessage, MetadataContent, TextContent)

import agent as coach  # noqa: E402
from conftest import SALES_1, FakeLLM  # noqa: E402

if not REAL:
    coach.service.llm = FakeLLM()

STEPS = [
    ("help", 1),
    (SALES_1, 4),                       # working notice + three analysis messages
    ({"send": "practice"}, 2),          # a card press: briefing + the customer's first line
    ("Before I show you anything, what happens today when a new lead comes in?", 1),
    ("hint", 1),
    ("end", 1),
    ("history", 1),
    ("manager", 1),
]
client = Agent(name="e2e-client", seed="e2e client seed phrase for the lango coach local test")
state = {"step": 0, "acks": 0, "log": [], "waiting": 0}


async def send_step(ctx: Context):
    if state["step"] >= len(STEPS):
        out = ROOT / "docs" / ("e2e_real_transcript.json" if REAL else "e2e_mock_transcript.json")
        out.write_text(json.dumps(state["log"], indent=1, ensure_ascii=False))
        cards = sum(1 for m in state["log"] if m.get("card"))
        print(f"E2E DONE: {len(STEPS)} steps, {state['acks']} acknowledgements, {cards} cards -> {out.name}", flush=True)
        os._exit(0)
    s, state["waiting"] = STEPS[state["step"]]
    state["step"] += 1
    text = json.dumps(s) if isinstance(s, dict) else s
    state["log"].append({"from": "user", "text": s})
    await ctx.send(coach.agent.address, ChatMessage(content=[TextContent(text=text)]))


@client.on_event("startup")
async def start(ctx: Context):
    await send_step(ctx)


@client.on_message(ChatAcknowledgement)
async def acked(ctx: Context, sender: str, msg: ChatAcknowledgement):
    state["acks"] += 1


@client.on_message(ChatMessage)
async def got(ctx: Context, sender: str, msg: ChatMessage):
    await ctx.send(sender, ChatAcknowledgement(acknowledged_msg_id=msg.msg_id))
    text = "\n".join(c.text for c in msg.content if isinstance(c, TextContent))
    state["log"].append({"from": "coach", "text": text, "card": any(isinstance(c, MetadataContent) for c in msg.content)})
    state["waiting"] -= 1
    if state["waiting"] <= 0:
        await send_step(ctx)


if __name__ == "__main__":
    bureau = Bureau()
    bureau.add(coach.agent)
    bureau.add(client)
    bureau.run()
