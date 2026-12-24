// The learner's meetings, as Lango uses them: which one is next, when to remind, what to say after one and
// at the end of the day. Pure rules with no runtime imports, so the unit tests run them directly.
//
// What is kept of a meeting is its title and its two times, on this device only (calendarStore.ts). Nothing
// here goes to the Lango server or to the AI. What is said after a meeting comes from the coaching already
// saved for the sessions heard during it: no new AI call, and nothing is made up when Lango was not on.
import type { Session } from './types';
import type { MeetingKey } from './meetings';

const MIN = 60 * 1000;

/** One meeting from the calendar. Times are in milliseconds. */
export type CalEvent = { id: string; title: string; start: number; end: number };

/** How long before a meeting Lango reminds. */
export const REMIND_BEFORE = 10 * MIN;
/** How long after a meeting its short message stays on Home. */
export const RECAP_FOR = 3 * 60 * MIN;

/** What the Google Calendar API returns for one event (only the fields Lango asks for). */
type GoogleEvent = {
  id?: string; summary?: string; status?: string; eventType?: string; hangoutLink?: string;
  start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string };
  conferenceData?: unknown;
  attendees?: { self?: boolean; responseStatus?: string }[];
};

/**
 * The meetings in a Google Calendar answer. A meeting is a timed event with other people or a call link.
 * Left out: all-day events, cancelled ones, ones the learner declined, and blocks that are not meetings
 * (focus time, out of office, working location, birthdays, tasks).
 */
export function fromGoogle(items: unknown): CalEvent[] {
  const out: CalEvent[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(items) ? (items as GoogleEvent[]) : []) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || seen.has(raw.id)) continue;
    if (raw.status === 'cancelled') continue;
    if (raw.eventType && raw.eventType !== 'default') continue;
    const start = raw.start?.dateTime ? Date.parse(raw.start.dateTime) : NaN;
    const end = raw.end?.dateTime ? Date.parse(raw.end.dateTime) : NaN;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const people = Array.isArray(raw.attendees) ? raw.attendees : [];
    if (people.some((a) => a?.self && a.responseStatus === 'declined')) continue;
    const withOthers = people.some((a) => !a?.self);
    if (!withOthers && !raw.hangoutLink && !raw.conferenceData) continue;
    seen.add(raw.id);
    out.push({ id: raw.id, title: String(raw.summary || '').replace(/\s+/g, ' ').trim().slice(0, 80), start, end });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Saved meetings read back from storage: anything malformed is dropped instead of breaking Home. */
export function cleanEvents(list: unknown): CalEvent[] {
  if (!Array.isArray(list)) return [];
  return list.filter((e): e is CalEvent => !!e && typeof e.id === 'string' && typeof e.title === 'string' && Number.isFinite(e.start) && Number.isFinite(e.end) && e.end > e.start);
}

export type Phase = 'later' | 'soon' | 'now' | 'over';

/** soon: within the reminder time before it starts. */
export function phaseOf(e: CalEvent, now: number): Phase {
  if (now >= e.end) return 'over';
  if (now >= e.start) return 'now';
  return e.start - now <= REMIND_BEFORE ? 'soon' : 'later';
}

/** The meeting that is on now, or the next one to start. Null when nothing is ahead. */
export function nextMeeting(events: CalEvent[], now: number): CalEvent | null {
  let best: CalEvent | null = null;
  for (const e of events) {
    if (e.end <= now) continue;
    if (!best || e.start < best.start) best = e;
  }
  return best;
}

/** The meeting that ended most recently, while its short message is still worth showing. */
export function lastEnded(events: CalEvent[], now: number): CalEvent | null {
  let best: CalEvent | null = null;
  for (const e of events) {
    if (e.end > now || now - e.end > RECAP_FOR) continue;
    if (!best || e.end > best.end) best = e;
  }
  return best;
}

/** Whole minutes until a time, never below 1 (a meeting 20 seconds away starts "in 1 min"). */
export const minutesUntil = (t: number, now: number) => Math.max(1, Math.ceil((t - now) / MIN));

/**
 * The learner's own speech heard during a meeting: recordings and Live Coach sessions that were being said
 * while it was on. A session is stamped when its coaching is ready, so the moment it was said is that time
 * less its length. Something recorded after the meeting ended is not the meeting, and a session belongs to
 * the meeting it started in, never also to the next one. Talks with the AI coach and samples are left out.
 */
export function sessionsIn(e: CalEvent, sessions: Session[]): Session[] {
  // One minute of grace for a clock that is slightly off; more would take the end of the meeting before.
  const from = e.start - MIN;
  return sessions.filter((s) => {
    if (s.source !== 'voice') return false;
    const said = s.createdAt - Math.max(0, s.durationSec || 0) * 1000;
    return said >= from && said < e.end;
  });
}

export type Recap = {
  /** How much of the meeting Lango heard. */
  sessions: number;
  words: number;
  /** The AI coach analysed at least one of them. When false, "nothing to correct" would not be true. */
  analysed: boolean;
  /** Something the coach said went well, in the coach's own words. Null when it named nothing. */
  well: string | null;
  /** One correction to take away. Null when the coach found none. */
  fix: { quote: string; better: string; why: string; sessionId: string } | null;
};

/**
 * The short message after a meeting: one thing said well first, then one correction. Built only from the
 * coaching saved for the sessions heard in it. Null when Lango heard nothing: then there is nothing to say.
 */
export function recapOf(e: CalEvent, sessions: Session[]): Recap | null {
  const heard = sessionsIn(e, sessions);
  if (!heard.length) return null;
  let well: string | null = null;
  let fix: Recap['fix'] = null;
  for (const s of heard) {
    const a = s.analysis;
    if (!a) continue;
    // Strengths were already checked against the corrections when the session was saved (analysis.ts).
    if (!well) well = (a.strengths || []).find((x) => typeof x === 'string' && x.trim()) || null;
    if (!fix) {
      const g = (a.grammar || []).find((x) => x.quote && x.fix);
      const v = g ? null : (a.vocabulary || []).find((x) => x.quote && x.better);
      if (g) fix = { quote: g.quote, better: g.fix, why: g.explanation || '', sessionId: s.id };
      else if (v) fix = { quote: v.quote, better: v.better, why: v.explanation || '', sessionId: s.id };
    }
  }
  return { sessions: heard.length, analysed: heard.some((s) => s.analysis?.engine === 'ai'), words: heard.reduce((n, s) => n + (s.wordCount || 0), 0), well, fix };
}

/** The meetings of one day (local midnight to the next), with what Lango heard in each. */
export function dayMeetings(events: CalEvent[], sessions: Session[], dayStart: number): { event: CalEvent; recap: Recap | null }[] {
  const next = new Date(dayStart);
  next.setDate(next.getDate() + 1);
  const end = next.getTime();
  return events.filter((e) => e.start >= dayStart && e.start < end).map((event) => ({ event, recap: recapOf(event, sessions) }));
}

// Guessing which rehearsal fits a meeting from its title, on the device. The title is never sent anywhere.
const SCENES: [MeetingKey, RegExp][] = [
  ['standup', /stand[\s-]?up|daily|scrum|sync|check[\s-]?in|status|weekly|اجتماع يومي|quotidien|diari[oa]|t(ä|ae)glich/i],
  ['manager', /1\s?[:\-/x]\s?1|one[\s-](on|to)[\s-]one|manager|review|feedback|performance|appraisal|salary|مدير|تقييم/i],
  ['client', /client|customer|sales|demo|vendor|supplier|kunde|cliente|عميل|زبون/i],
  ['idea', /pitch|present|proposal|idea|brainstorm|kick[\s-]?off|workshop|عرض|فكرة/i],
  ['disagree', /negotiat|retro|post[\s-]?mortem|escalat|conflict|تفاوض/i],
];

/** The rehearsal that fits this meeting, or null when the title does not say (the learner then picks one). */
export function sceneFor(title: string): MeetingKey | null {
  for (const [key, re] of SCENES) if (re.test(title)) return key;
  return null;
}

/**
 * The next moment the app should look at the calendar again while it is open: a reminder coming due, or a
 * meeting ending (its short message may be ready a few minutes later). Null when nothing is ahead.
 */
export function nextWake(events: CalEvent[], now: number): { at: number; kind: 'remind' | 'recap'; event: CalEvent } | null {
  let best: { at: number; kind: 'remind' | 'recap'; event: CalEvent } | null = null;
  const offer = (at: number, kind: 'remind' | 'recap', event: CalEvent) => { if (at > now && (!best || at < best.at)) best = { at, kind, event }; };
  for (const e of events) {
    offer(e.start - REMIND_BEFORE, 'remind', e);
    offer(e.end + 3 * MIN, 'recap', e);
  }
  return best;
}

/** How old the saved calendar is, in words the screen translates. */
export function ageOf(fetchedAt: number, now: number): { text: string; vars?: Record<string, number> } {
  const mins = Math.floor((now - fetchedAt) / MIN);
  if (mins < 2) return { text: 'Updated just now' };
  if (mins < 60) return { text: 'Updated {n} min ago', vars: { n: mins } };
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours === 1 ? { text: 'Updated 1 hour ago' } : { text: 'Updated {n} hours ago', vars: { n: hours } };
  const days = Math.floor(hours / 24);
  return days === 1 ? { text: 'Updated yesterday' } : { text: 'Updated {n} days ago', vars: { n: days } };
}

/** The saved calendar covers two weeks. After a day without an update, meetings added since are missing. */
export const isStale = (fetchedAt: number, now: number) => now - fetchedAt > 24 * 60 * MIN;
