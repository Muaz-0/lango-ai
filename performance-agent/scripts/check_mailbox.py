"""Checks the Agentverse mailbox for THIS agent, with real requests, and says what is wrong.

    cd performance-agent && source .venv/bin/activate
    python scripts/check_mailbox.py           # read-only: identity, clock, can the mailbox be read?
    python scripts/check_mailbox.py --send    # also delivers one real test chat message to the agent's mailbox

Nothing secret is printed: not the seed phrase, not a key, not the signed sign-in. It uses the same seed and the
same sign-in method as agent.py, makes no new identity and creates no mailbox.

For the --send proof, stop the agent first: the message is then left waiting in the mailbox, where this script
finds it. Start the agent afterwards and it picks the message up (its log shows a new conversation).
"""
from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from secrets import token_bytes

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
load_dotenv(ROOT / ".env")

from uagents.config import MAILBOX_POLL_INTERVAL_SECONDS  # noqa: E402
from uagents.mailbox import ATTESTATION_CLOCK_SKEW_TOLERANCE_SECONDS as SKEW  # noqa: E402
from uagents_core.config import AgentverseConfig  # noqa: E402
from uagents_core.identity import Identity  # noqa: E402
from uagents_core.storage import compute_attestation  # noqa: E402

from coach.mailbox_clock import IGNORE_BELOW_SECONDS, offset_from_date_header  # noqa: E402

AV = AgentverseConfig()


def sign_in(identity: Identity, offset: float) -> str:
    """The mailbox sign-in exactly as uagents makes it, with 'now' moved by `offset` seconds."""
    now = datetime.now(timezone.utc) + timedelta(seconds=offset)
    return compute_attestation(identity=identity, validity_start=now - timedelta(seconds=SKEW),
                               validity_secs=int(MAILBOX_POLL_INTERVAL_SECONDS * 1000) + SKEW,
                               nonce=token_bytes(nbytes=32))


def read_mailbox(client: httpx.Client, identity: Identity, offset: float) -> tuple[int, list]:
    r = client.get(f"{AV.agents_api}/{identity.address}/mailbox",
                   headers={"Authorization": f"Agent {sign_in(identity, offset)}"})
    try:
        items = r.json() if r.status_code == 200 else []
    except ValueError:
        items = []
    return r.status_code, items if isinstance(items, list) else []


def server_offset(client: httpx.Client) -> float | None:
    sent = datetime.now(timezone.utc)
    r = client.head(AV.url)
    return offset_from_date_header(r.headers.get("Date"), sent, datetime.now(timezone.utc))


def verdict(local: int, aligned: int, offset: float | None) -> str:
    if local == 200:
        return "OK: the mailbox accepts this agent's sign-in. Messages can be retrieved."
    if local == 401 and aligned == 200:
        return (f"ROOT CAUSE: this computer's clock. It is {abs(offset or 0):.0f} s "
                f"{'behind' if (offset or 0) > 0 else 'ahead of'} Agentverse, so the sign-in's time window is refused "
                "(401). The updated agent.py signs on Agentverse's time and works. Also turn on automatic date and "
                "time on this computer.")
    if local == 404 or aligned == 404:
        return ("No mailbox exists for this address. Open the Agent inspector link the agent prints, choose Connect, "
                "then Mailbox. Do not create a second agent.")
    if local == 401 and aligned == 401:
        return ("NOT the clock: Agentverse refuses this agent's sign-in even on its own time. Reconnect through the "
                "supported flow: start the agent, open the Agent inspector link it prints, Connect, Mailbox, signed in "
                "to the same Agentverse account that owns this agent. Do not change the seed phrase.")
    return f"Unexpected answers from Agentverse ({local} / {aligned}). Run again in a minute."


def send_test(client: httpx.Client, target: str) -> int:
    """One real chat message to the agent, from a throwaway sender made for this test only."""
    from uagents_core.contrib.protocols.chat import ChatMessage, TextContent
    from uagents_core.models import Model
    from uagents_core.utils.messages import generate_message_envelope
    sender = Identity.generate()
    msg = ChatMessage(content=[TextContent(text="hi (mailbox test from check_mailbox.py)")])
    env = generate_message_envelope(destination=target, message_schema_digest=Model.build_schema_digest(msg),
                                    message_body=json.loads(msg.model_dump_json()), sender=sender)
    r = client.post(AV.mailbox_endpoint, content=env.model_dump_json(), headers={"content-type": "application/json"})
    return r.status_code


def main() -> int:
    seed = os.getenv("AGENT_SEED_PHRASE", "")
    if not seed:
        print("AGENT_SEED_PHRASE is not set in performance-agent/.env. Without it the agent gets a new address on every "
              "run, and no mailbox belongs to it. Nothing was checked.")
        return 2
    identity = Identity.from_seed(seed, 0)  # exactly how uagents derives the agent's key from the seed
    print(f"1. Agent address from your seed: {identity.address}")
    print("   It must be the same address Agentverse shows for your agent. If not, the .env being read is not the one")
    print(f"   you registered with (this script read {ROOT / '.env'}).")
    with httpx.Client(timeout=20.0) as client:
        try:
            offset = server_offset(client)
        except httpx.HTTPError as e:
            print(f"Could not reach {AV.url} ({type(e).__name__}). Check this computer's internet connection.")
            return 2
        if offset is None:
            print("2. Clock: Agentverse sent no readable time; skipping the clock comparison.")
        else:
            state = "in step" if abs(offset) < IGNORE_BELOW_SECONDS else ("BEHIND" if offset > 0 else "AHEAD")
            print(f"2. Clock: this computer is {abs(offset):.1f} s {'behind' if offset > 0 else 'ahead of'} Agentverse "
                  f"({state}; the mailbox allows {SKEW} s).")
        local, items = read_mailbox(client, identity, 0.0)
        aligned, items2 = read_mailbox(client, identity, offset or 0.0)
        print(f"3. Mailbox read with this computer's clock: HTTP {local}"
              + (f", {len(items)} message(s) waiting" if local == 200 else ""))
        print(f"   Mailbox read with Agentverse's clock:    HTTP {aligned}"
              + (f", {len(items2)} message(s) waiting" if aligned == 200 else ""))
        print(f"4. {verdict(local, aligned, offset)}")
        if "--send" in sys.argv:
            if 200 not in (local, aligned):
                print("5. Test message not sent: the mailbox cannot be read, so its arrival could not be checked.")
                return 1
            use = (offset or 0.0) if aligned == 200 else 0.0
            before = len(items2 if aligned == 200 else items)
            status = send_test(client, identity.address)
            print(f"5. Test chat message sent to the agent through Agentverse: HTTP {status}")
            if status >= 300:
                print("   Agentverse did not accept it, so delivery could not be tested.")
                return 1
            _, after = read_mailbox(client, identity, use)
            if len(after) > before:
                print(f"   It is waiting in the mailbox ({len(after)} message(s)): retrieval works. Start the agent; it")
                print("   takes the message and its log shows the new conversation, which proves receipt.")
            else:
                print("   Accepted, and not waiting in the mailbox: the running agent already took it. Its terminal")
                print("   should show the new conversation, which proves receipt.")
    return 0 if 200 in (local, aligned) else 1


if __name__ == "__main__":
    raise SystemExit(main())
