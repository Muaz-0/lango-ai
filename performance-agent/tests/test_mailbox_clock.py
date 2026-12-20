"""The mailbox sign-in is built on Agentverse's clock, so a wrong computer clock no longer causes a 401."""
import base64
import struct
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime

from uagents_core.config import AgentverseConfig
from uagents_core.identity import Identity

from coach.mailbox_clock import ClockAlignedMailboxClient, describe, offset_from_date_header


def window(attestation: str) -> tuple[int, int]:
    payload = base64.b64decode(attestation.split(":")[1])
    return struct.unpack(">QQ", payload[33:49])


def test_offset_is_read_from_the_date_header():
    t = datetime(2026, 12, 20, 12, 0, 0, tzinfo=timezone.utc)
    server = format_datetime(t + timedelta(seconds=300), usegmt=True)
    assert round(offset_from_date_header(server, t, t + timedelta(seconds=2))) == 299  # midpoint of the request
    assert offset_from_date_header(None, t, t) is None and offset_from_date_header("not a date", t, t) is None


def test_the_sign_in_window_follows_agentverse_time_and_ignores_small_differences():
    client = ClockAlignedMailboxClient(Identity.generate(), AgentverseConfig())
    now = datetime.now(timezone.utc).timestamp()
    start, end = window(client.attestation)
    assert abs(start - (now - 60)) < 3 and end - start == 1060           # same as uagents when the clocks agree
    client.set_offset(-400)                                              # this computer is 400 s ahead
    start, _ = window(client.attestation)
    assert abs(start - (now - 400 - 60)) < 3
    client.set_offset(2.0)                                               # tiny differences are left alone
    start, _ = window(client.attestation)
    assert abs(start - (now - 60)) < 3
    assert "in step" in describe(1.0) and "ahead of" in describe(-90) and "behind" in describe(90)
    assert "could not read" in describe(None)


def test_the_agent_uses_the_aligned_client_without_changing_its_identity(monkeypatch, tmp_path):
    monkeypatch.setenv("AGENT_SEED_PHRASE", "test seed phrase for the mailbox clock check only")
    monkeypatch.setenv("COACH_DB_PATH", str(tmp_path / "a.db"))
    import importlib
    import agent as module
    module = importlib.reload(module)
    client = module.agent.mailbox_client
    assert isinstance(client, ClockAlignedMailboxClient)
    assert client._identity.address == module.agent.address == Identity.from_seed(
        "test seed phrase for the mailbox clock check only", 0).address
