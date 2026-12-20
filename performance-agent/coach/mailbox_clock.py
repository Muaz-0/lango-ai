"""Mailbox sign-in that does not depend on this computer's clock being right.

How the Agentverse mailbox checks the agent (uagents 0.27): every poll sends `Authorization: Agent <attestation>`.
The attestation is made here, not stored: the agent's public key, a validity window, and a random nonce, signed with
the agent's private key. The window is taken from the LOCAL clock (from 60 seconds ago to about 17 minutes ahead).
Agentverse compares it with its own clock, so a computer whose clock is off by more than the 60-second allowance is
refused with `401 {"detail":"Could not validate credentials"}`, even though registering the same agent worked
(registration signs a challenge from Agentverse and involves no clock).

This module measures how far this computer's clock is from Agentverse's (from the `Date` header of an ordinary
HTTPS response) and builds the window on Agentverse's time. The agent's identity, address, seed and mailbox are not
touched, and nothing secret is logged. When the clocks agree it behaves exactly like the library.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from secrets import token_bytes

import aiohttp
from uagents.mailbox import ATTESTATION_CLOCK_SKEW_TOLERANCE_SECONDS, MailboxClient
from uagents_core.storage import compute_attestation

# Below this the clocks agree well enough; the library's own 60-second allowance covers the rest.
IGNORE_BELOW_SECONDS = 5.0
REMEASURE_SECONDS = 600


def offset_from_date_header(date_header: str | None, sent_at: datetime, received_at: datetime) -> float | None:
    """Seconds to ADD to this computer's clock to get the server's time, from an HTTP `Date` header. The header is
    taken to be the server's time halfway through the request. None when the header is missing or unreadable."""
    if not date_header:
        return None
    try:
        server = parsedate_to_datetime(date_header)
    except (TypeError, ValueError):
        return None
    if server.tzinfo is None:
        server = server.replace(tzinfo=timezone.utc)
    midpoint = sent_at + (received_at - sent_at) / 2
    return (server - midpoint).total_seconds()


async def measure_offset(url: str, timeout: float = 10.0) -> float | None:
    """How far Agentverse's clock is from this computer's, in seconds (positive: Agentverse is ahead)."""
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=timeout), trust_env=True) as session:
            sent = datetime.now(timezone.utc)
            async with session.head(url, allow_redirects=False) as resp:
                received = datetime.now(timezone.utc)
                return offset_from_date_header(resp.headers.get("Date"), sent, received)
    except Exception:  # no network, DNS, TLS: keep the library's behaviour
        return None


def describe(offset: float | None) -> str:
    if offset is None:
        return "could not read Agentverse's clock; using this computer's clock"
    if abs(offset) < IGNORE_BELOW_SECONDS:
        return f"in step with Agentverse ({offset:+.1f} s)"
    side = "behind" if offset > 0 else "ahead of"
    return (f"this computer's clock is {abs(offset):.0f} s {side} Agentverse; mailbox sign-ins now use Agentverse's "
            f"time. Turn on automatic date and time on this computer to fix the clock itself")


class ClockAlignedMailboxClient(MailboxClient):
    """The library's mailbox client, with the attestation window built on Agentverse's clock."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._offset = 0.0

    def set_offset(self, offset: float | None) -> None:
        new = offset if offset is not None and abs(offset) >= IGNORE_BELOW_SECONDS else 0.0
        if new != self._offset:
            self._offset = new
            self._attestation = None  # the next poll signs a fresh window

    async def run(self):
        offset = await measure_offset(self._agentverse.url)
        self.set_offset(offset)
        self._logger.info(f"Mailbox clock check: {describe(offset)}")
        asyncio.get_running_loop().create_task(self._remeasure())
        await super().run()

    async def _remeasure(self):
        while True:
            await asyncio.sleep(REMEASURE_SECONDS)
            offset = await measure_offset(self._agentverse.url)
            if offset is not None:
                if abs(offset - self._offset) >= IGNORE_BELOW_SECONDS:
                    self._logger.info(f"Mailbox clock check: {describe(offset)}")
                self.set_offset(offset)

    @property
    def attestation(self) -> str:
        """Same as the library's, but 'now' is Agentverse's time."""
        skew = ATTESTATION_CLOCK_SKEW_TOLERANCE_SECONDS
        now = datetime.now(timezone.utc) + timedelta(seconds=self._offset)
        if self._attestation is None or self._attestation_expiry - now.timestamp() < skew:
            self._attestation = compute_attestation(
                identity=self._identity,
                validity_start=now - timedelta(seconds=skew),
                validity_secs=self._attestation_validity_secs + skew,
                nonce=token_bytes(nbytes=32),
            )
            self._attestation_expiry = int(now.timestamp()) + self._attestation_validity_secs
        return self._attestation


def align_mailbox_clock(agent, logger: logging.Logger | None = None) -> bool:
    """Swaps the agent's mailbox client for the clock-aligned one, before the agent runs. Returns False (and changes
    nothing) when the agent has no mailbox or the library is laid out differently than expected."""
    current = getattr(agent, "_mailbox_client", None)
    if not isinstance(current, MailboxClient) or isinstance(current, ClockAlignedMailboxClient):
        return False
    try:
        agent._mailbox_client = ClockAlignedMailboxClient(current._identity, current._agentverse, current._logger)
    except AttributeError:
        (logger or logging.getLogger(__name__)).warning("Mailbox clock alignment not applied: unexpected uagents layout")
        return False
    return True
