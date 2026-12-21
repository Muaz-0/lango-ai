"""Lango AI: Customer Performance & Coaching Agent, as a Fetch.ai uAgent on the Agent Chat Protocol (ASI:One).

Run:  python agent.py          (reads settings from .env; see START_HERE.md)
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

from dotenv import load_dotenv
from uagents import Agent, Context, Protocol
from uagents_core.contrib.protocols.chat import (
    ChatAcknowledgement,
    ChatMessage,
    EndSessionContent,
    MetadataContent,
    StartSessionContent,
    Resource,
    ResourceContent,
    TextContent,
    chat_protocol_spec,
)
from uagents_core.contrib.protocols.chat.cards import (
    CtaAction,
    DetailCardPayload,
    create_card_content,
    extract_card_response,
)

from coach import attachments
from coach.llm import ChatClient
from coach.service import CoachService
from coach.mailbox_clock import align_mailbox_clock
from coach.store import Store

load_dotenv()
ROOT = Path(__file__).parent

AGENT_NAME = os.getenv("AGENT_NAME", "lango-performance-coach")
SEED = os.getenv("AGENT_SEED_PHRASE", "")
PORT = int(os.getenv("AGENT_PORT", "8002"))
DESCRIPTION = ("Business performance assistant for Sales and Customer Service. Starts with your day, prepares and "
               "rehearses your next meeting, analyzes calls with quoted evidence, remembers each customer, drafts "
               "follow-ups, and books or moves meetings only after you confirm. Demo data is labelled simulated.")

service = CoachService(Store(os.getenv("COACH_DB_PATH", str(ROOT / "coach.db"))), ChatClient())

# Shown on the agent's Agentverse profile and in ASI:One.
HANDLE = os.getenv("AGENT_HANDLE", "lango-coach")
# The picture and banner come from the logo kit in docs/brand/, served by GitHub at a fixed commit.
AVATAR_URL = "https://raw.githubusercontent.com/Muaz-0/lango-ai/2ca13a5207356317e7c3b863a1fe72f117ba564b/performance-agent/docs/brand/lango-ai-icon-1024.png"
BANNER_URL = "https://raw.githubusercontent.com/Muaz-0/lango-ai/2ca13a5207356317e7c3b863a1fe72f117ba564b/performance-agent/docs/brand/lango-ai-banner.png"
# Suggested first messages that Agentverse and ASI:One show as one-tap prompts in the chat (Agentverse allows five).
# In ASI:One a message without an @mention goes to ASI:One's own assistant, so each prompt carries the mention; the agent
# removes it before reading the message.
MENTION = "@lango-performance-coach"
# General requests a newcomer understands without knowing the demo's customers; each one leads to the next step.
STARTER_PROMPTS = [f"{MENTION} {p}" for p in ("What needs my attention today?", "Prepare me for my next meeting",
                                              "Book a follow-up meeting next week", "Analyze a sample call",
                                              "Start the guided demo")]

agent = Agent(
    name=AGENT_NAME,
    seed=SEED or None,
    port=PORT,
    mailbox=True,
    handle_messages_concurrently=True,
    readme_path=str(ROOT / "README.md"),
    handle=HANDLE,
    avatar_url=AVATAR_URL,
    banner_url=BANNER_URL,
    description=DESCRIPTION,
    publish_agent_details=True,
)
# The mailbox signs each poll with a time window from this computer's clock; a clock that is off makes Agentverse
# answer 401. This keeps the window on Agentverse's time. Identity, seed, address and mailbox are unchanged.
align_mailbox_clock(agent)


# uagents 0.27 sends no starter prompts when the Inspector connects the agent; add them so a reconnect keeps them.
_base_profile = agent._build_registration_profile


def _profile_with_prompts():
    profile = _base_profile()
    return profile.model_copy(update={"starter_prompts": STARTER_PROMPTS}) if profile.readme else profile


agent._build_registration_profile = _profile_with_prompts
protocol = Protocol(spec=chat_protocol_spec)

# One message per user at a time: messages from the same user are handled in order.
_user_locks: dict[str, asyncio.Lock] = {}


def parse_inbound(msg: ChatMessage) -> tuple[str, dict | None, str | None]:
    """Returns (text, card selection, special). special is 'start', 'end' or 'cancelled'."""
    texts, selection, special = [], None, None
    for item in msg.content:
        if isinstance(item, TextContent):
            texts.append(item.text)
        elif isinstance(item, MetadataContent):
            resp = extract_card_response(item)
            if resp is not None:
                if resp.cancelled:
                    special = "cancelled"
                selection = dict(resp.selection or {})
                if resp.text:
                    texts.append(resp.text)
        elif isinstance(item, StartSessionContent):
            special = special or "start"
        elif isinstance(item, EndSessionContent):
            special = special or "end"
    text = "\n".join(t for t in texts if t).strip()
    # Some clients send a card press as JSON text.
    if selection is None and text.startswith("{") and text.endswith("}"):
        try:
            data = json.loads(text)
            if isinstance(data, dict) and ("send" in data or "action" in data):
                selection, text = data, ""
        except ValueError:
            pass
    return text, selection, special


def file_contents(r: dict, sender: str, upload) -> tuple[list, list[str]]:
    """ResourceContent for each file of a reply (a report PDF and its picture), and the names that could not be
    sent. Runs in a thread: the storage client is blocking."""
    out, failed = [], []
    for f in r.get("files") or []:
        try:
            asset_id, uri = upload(f["name"], f["mime"], f["data"], sender)
            out.append(ResourceContent(resource_id=UUID(asset_id), resource=Resource(
                uri=uri, metadata={"mime_type": f["mime"], "role": "report", "name": f["name"]})))
        except Exception:  # the text still arrives; say plainly that the file did not
            logging.getLogger("lango").exception("Could not attach %s", f["name"])
            failed.append(f["name"])
    return out, failed


def to_message(r: dict, files: list | None = None) -> ChatMessage:
    content: list = [TextContent(text=r["text"])] + list(files or [])
    if r.get("card") and r.get("buttons"):
        content.append(create_card_content(DetailCardPayload(
            title=r["card"],
            ctas=[CtaAction(label=b["label"][:40], selection={"send": b["send"]}, primary=i == 0)
                  for i, b in enumerate(r["buttons"][:4])])))
    return ChatMessage(content=content)


async def respond(user: str, text: str, selection: dict | None, special: str | None) -> list[dict]:
    if special == "start" and not text and not selection:
        return await asyncio.to_thread(service.welcome, user)
    if special == "cancelled":
        return [{"text": "No problem. Type your answer instead, or say **help**.", "card": None, "buttons": []}]
    if not text and not selection:
        return []
    lock = _user_locks.setdefault(user, asyncio.Lock())
    async with lock:
        return await asyncio.to_thread(service.handle, user, text, selection)


# Nobody should wait in silence. Most answers take under ten seconds; if one is still running after STILL_WORKING
# seconds the person is told, and after TAKING_LONG seconds told plainly that it is slow and will still arrive.
STILL_WORKING = float(os.getenv("STATUS_AFTER_SECONDS", "20"))
TAKING_LONG = float(os.getenv("SLOW_NOTICE_AFTER_SECONDS", "60"))


async def answer_with_status(ctx, sender: str, work) -> list[dict]:
    task = asyncio.ensure_future(work)
    try:
        return await asyncio.wait_for(asyncio.shield(task), timeout=STILL_WORKING)
    except asyncio.TimeoutError:
        await ctx.send(sender, ChatMessage(content=[TextContent(text="⏳ Still working on it. Thanks for waiting.")]))
    try:
        return await asyncio.wait_for(asyncio.shield(task), timeout=max(0.05, TAKING_LONG - STILL_WORKING))
    except asyncio.TimeoutError:
        await ctx.send(sender, ChatMessage(content=[TextContent(text=(
            "⏳ This is taking longer than usual: the AI model is slow right now. The answer will arrive here as soon "
            "as it is ready, or say `retry` in a minute."))]))
    return await task


def resource_ids(msg: ChatMessage) -> list[str]:
    return [str(item.resource_id) for item in msg.content if isinstance(item, ResourceContent)]


@protocol.on_message(ChatMessage)
async def on_chat(ctx: Context, sender: str, msg: ChatMessage):
    await ctx.send(sender, ChatAcknowledgement(timestamp=datetime.now(timezone.utc), acknowledged_msg_id=msg.msg_id))
    text, selection, special = parse_inbound(msg)
    files = resource_ids(msg)
    if files:  # a transcript or recording sent as a file
        file_text, answer, audio = await asyncio.to_thread(attachments.read, files,
                                                           attachments.download_with(agent._identity))
        if answer:
            await ctx.send(sender, to_message(answer))
            return
        if audio:  # a call recording: analyse it and send the report back
            await ctx.send(sender, ChatMessage(content=[TextContent(text="🎧 Got your recording. Listening and "
                                                                         "scoring it now, about a minute.")]))
            typed = text
            lock = _user_locks.setdefault(sender, asyncio.Lock())

            async def work():
                async with lock:
                    return await asyncio.to_thread(service.analyze_recording, sender, audio, typed)
            try:
                replies = await answer_with_status(ctx, sender, work())
            except Exception:
                ctx.logger.exception("Recording analysis failed")
                replies = [{"text": "Sorry, the recording could not be analysed. Please try again.", "card": None,
                            "buttons": []}]
            await send_replies(ctx, sender, replies)
            return
        text = f"{text}\n{file_text}".strip() if text and not file_text.startswith(text) else file_text
    try:
        notice = service.working_notice(sender, text) if text and not selection else None
        if notice:
            await ctx.send(sender, ChatMessage(content=[TextContent(text=notice)]))
        replies = await answer_with_status(ctx, sender, respond(sender, text, selection, special))
    except Exception:  # never leave the user without an answer; never log their content
        ctx.logger.exception("Unhandled error while processing a message")
        replies = [{"text": "Sorry, something went wrong on my side. Please try again.", "card": None, "buttons": []}]
    await send_replies(ctx, sender, replies)


async def send_replies(ctx: Context, sender: str, replies: list[dict]) -> None:
    for r in replies:
        files, failed = [], []
        if r.get("files"):
            files, failed = await asyncio.to_thread(file_contents, r, sender, attachments.uploader(agent._identity))
            if failed and not files:
                r = {**r, "text": r["text"] + "\n\n⚠️ The report file could not be attached here. Try again in a "
                                              "minute, or open the browser workspace."}
        await ctx.send(sender, to_message(r, files))


@protocol.on_message(ChatAcknowledgement)
async def on_ack(ctx: Context, sender: str, msg: ChatAcknowledgement):
    pass


@agent.on_event("startup")
async def startup(ctx: Context):
    ctx.logger.info(f"Lango Performance Coach address: {agent.address}")
    # The page to share. Not the /playground/chat page: that one is the owner's test window and other people cannot
    # use it. People reach the agent only while this program is running and the mailbox is connected.
    ctx.logger.info(f"Public page to share: https://agentverse.ai/agents/details/{agent.address}")
    if not service.llm.configured:
        ctx.logger.warning("ASI1_API_KEY is not set: the agent will answer but cannot analyse calls. See START_HERE.md.")
    if not SEED:
        ctx.logger.warning("AGENT_SEED_PHRASE is not set: this run has a NEW address, so every link you shared before "
                           "points to an agent that no longer answers. Set it in .env and restart. See START_HERE.md.")


agent.include(protocol, publish_manifest=True)

def _only_copy() -> object | None:
    """Two copies with the same seed share one mailbox, and each message goes to whichever copy takes it first: an
    old copy left running answers with old behaviour. On this computer a second copy refuses to start. Returns the
    open lock file (keep it open while running), or None where locking is not available."""
    try:
        import fcntl
    except ImportError:  # Windows: no lock, the startup log still shows the version
        return None
    lock = open(ROOT / ".agent.lock", "a+")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        lock.seek(0)
        other = lock.read().strip() or "unknown"
        print(f"Another copy of this agent is already running on this computer (process {other}). Two copies would "
              f"share one mailbox and answer people at random. Stop it first: pkill -f agent.py", flush=True)
        raise SystemExit(3)
    lock.seek(0)
    lock.truncate()
    lock.write(str(os.getpid()))
    lock.flush()
    return lock


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    _lock = _only_copy()
    from coach.version import VERSION
    logging.getLogger("lango").info(f"Lango Performance Coach version {VERSION}. Only one copy may run with this "
                                    f"seed phrase, on any computer.")
    agent.run()
