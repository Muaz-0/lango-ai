"""Reading dates and times out of a sentence: "tomorrow", "next Tuesday afternoon", "Friday at 2 PM", "22 Dec",
"the next 7 days". Pure functions on an explicit "now" and time zone, so they are easy to test and never guess the
current time from the machine."""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov",
                                      "dec"], 1)}
# Parts of the day, as working-hour windows.
PARTS = {"morning": (time(9), time(12)), "afternoon": (time(12), time(17)), "evening": (time(17), time(20)),
         "lunchtime": (time(12), time(14)), "end of day": (time(16), time(18))}
WORK = (time(9), time(17))


def zone(name: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(name or "UTC")
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("UTC")


@dataclass
class When:
    """What a sentence says about time. `day` is set for one day, `start_day`/`end_day` for a range (inclusive),
    `at` for a clock time, `part` for morning/afternoon/evening, `minutes` for a stated length."""
    day: date | None = None
    start_day: date | None = None
    end_day: date | None = None
    at: time | None = None
    part: str | None = None
    minutes: int | None = None

    @property
    def found(self) -> bool:
        return bool(self.day or self.start_day or self.at or self.part)

    def window(self, tz: ZoneInfo) -> tuple[datetime, datetime] | None:
        """The stretch of time the sentence points at, in the given zone."""
        first = self.day or self.start_day
        last = self.day or self.end_day or first
        if not first:
            return None
        if self.at:
            s = datetime.combine(first, self.at, tz)
            return s, s + timedelta(minutes=self.minutes or 30)
        lo, hi = PARTS.get(self.part or "", (time(0), time(0)))
        if self.part:
            return datetime.combine(first, lo, tz), datetime.combine(last, hi, tz)
        return datetime.combine(first, time(0), tz), datetime.combine(last + timedelta(days=1), time(0), tz)


def _clock(text: str) -> time | None:
    low = text.lower()
    if re.search(r"\bnoon\b|\bmidday\b", low):
        return time(12)
    m = re.search(r"\b(?:at\s+)?(\d{1,2})(?::|\.)(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?(?!\d)", low)
    if not m:
        m2 = re.search(r"\b(?:at\s+)?(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.)", low) or re.search(r"\bat\s+(\d{1,2})\b(?!\s*(?:min|hour|day|percent|%))", low)
        if not m2:
            return None
        hour, minute, ampm = int(m2.group(1)), 0, (m2.group(2) if m2.lastindex and m2.lastindex >= 2 else None)
    else:
        hour, minute, ampm = int(m.group(1)), int(m.group(2)), m.group(3)
    if ampm:
        ampm = ampm.replace(".", "")
        if hour == 12:
            hour = 0
        if ampm == "pm":
            hour += 12
    elif hour < 8:  # "at 2" in business talk means the afternoon
        hour += 12
    if not (0 <= hour < 24 and 0 <= minute < 60):
        return None
    return time(hour, minute)


def _length(text: str) -> int | None:
    low = text.lower()
    m = re.search(r"\b(\d{1,3})\s*(?:min|mins|minutes)\b", low)
    if m:
        return int(m.group(1))
    m = re.search(r"\b(\d(?:\.\d)?|an|one|half an)\s*(?:hour|hr)s?\b", low)
    if m:
        v = m.group(1)
        return 30 if v == "half an" else 60 if v in ("an", "one") else int(float(v) * 60)
    return None


def parse(text: str, now: datetime) -> When:
    """Reads the time a sentence refers to, relative to `now` (an aware datetime in the person's zone)."""
    low = " " + re.sub(r"\s+", " ", str(text or "").lower()) + " "
    today = now.date()
    w = When(at=_clock(low), minutes=_length(low))
    for part in PARTS:
        if f" {part}" in low:
            w.part = part
            break
    if re.search(r"\bday after tomorrow\b", low):
        w.day = today + timedelta(days=2)
    elif re.search(r"\btomorrow\b", low):
        w.day = today + timedelta(days=1)
    elif re.search(r"\b(today|tonight|this (?:morning|afternoon|evening))\b", low):
        w.day = today
    elif re.search(r"\bthis week\b", low):
        w.start_day, w.end_day = today, today + timedelta(days=6 - today.weekday())
    elif re.search(r"\bnext week\b", low) and not re.search(r"\bnext week (on )?(" + "|".join(WEEKDAYS) + r")\b", low):
        start = today + timedelta(days=7 - today.weekday())
        w.start_day, w.end_day = start, start + timedelta(days=4)
    else:
        m = re.search(r"\b(?:next|in the next|over the next|coming)\s+(\d{1,2})\s+days\b", low)
        if m:
            w.start_day, w.end_day = today, today + timedelta(days=int(m.group(1)) - 1)
        m = re.search(r"\b(?:(next|this|coming)\s+)?(?:week\s+(?:on\s+)?)?(" + "|".join(WEEKDAYS) + r")\b", low)
        if m and not w.start_day:
            target = WEEKDAYS.index(m.group(2))
            ahead = (target - today.weekday()) % 7
            if ahead == 0:
                ahead = 7 if m.group(1) == "next" else 0
            elif m.group(1) == "next" and ahead < 7 and "next week" in low:
                ahead += 7 if today.weekday() < target else 0
            w.day = today + timedelta(days=ahead)
        m = re.search(r"\b(\d{4})-(\d{2})-(\d{2})\b", low)
        if m:
            w.day = date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        m = (re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+(" + "|".join(MONTHS) + r")[a-z]*\b", low)
             or re.search(r"\b(" + "|".join(MONTHS) + r")[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b", low))
        if m and not re.search(r"\d{4}-\d{2}-\d{2}", low):
            a, b = m.group(1), m.group(2)
            d, mon = (int(a), MONTHS[b[:3]]) if a.isdigit() else (int(b), MONTHS[a[:3]])
            try:
                cand = date(today.year, mon, d)
                w.day = cand if cand >= today - timedelta(days=60) else date(today.year + 1, mon, d)
            except ValueError:
                pass
    if (w.at or w.part) and not (w.day or w.start_day):
        w.day = today if (w.at is None or datetime.combine(today, w.at, now.tzinfo) > now) else today + timedelta(1)
    return w


def nice(dt: datetime, tz: ZoneInfo, now: datetime | None = None) -> str:
    """'Tue 22 Dec, 10:00 (in 2 days)' in the person's zone."""
    local = dt.astimezone(tz)
    out = f"{local.strftime('%a')} {local.day} {local.strftime('%b')}, {local.strftime('%H:%M')}"
    if now:
        days = (local.date() - now.astimezone(tz).date()).days
        out += (" (today)" if days == 0 else " (tomorrow)" if days == 1 else f" (in {days} days)" if 1 < days < 15
                else " (yesterday)" if days == -1 else f" ({-days} days ago)" if days < -1 else "")
    return out


def span(start: datetime, end: datetime, tz: ZoneInfo, now: datetime | None = None) -> str:
    """'Tue 22 Dec, 10:00–10:45 (in 2 days)'."""
    head = nice(start, tz, now)
    rel = head[head.index(" ("):] if " (" in head else ""
    return head[:len(head) - len(rel)] + "–" + end.astimezone(tz).strftime("%H:%M") + rel
