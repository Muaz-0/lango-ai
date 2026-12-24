// Reading the learner's Google Calendar, from the browser, straight from Google. The Lango server is not
// involved and never sees the calendar or the key.
//
// How it works: a tap sends the learner to Google, where they choose the account and allow Lango to see their
// events (read only). Google sends them back to /calendar with a key that works for one hour. The key is held
// in memory only: it is never written to storage, so closing or reloading the page forgets it. Updating the
// calendar later needs a tap, and goes through Google again when the key is gone.
//
// Web only for now. Phone app builds have no connection yet (see docs/CALENDAR.md).
import { Platform } from 'react-native';
import { fromGoogle, type CalEvent } from './calendar';

/** The public id of Lango's Google sign-in. Not a secret. Without it the calendar connection is not offered. */
export const GOOGLE_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || '';
export const calendarAvailable = Platform.OS === 'web' && !!GOOGLE_CLIENT_ID;

/** Read only, events only: Lango cannot change the calendar. */
const SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly';
const STATE_KEY = 'lango:calendar-state';
const DAY = 24 * 60 * 60 * 1000;
/** How far ahead meetings are read. */
export const DAYS_AHEAD = 14;

let token: { value: string; until: number } | null = null;
export const hasKey = () => !!token && token.until > Date.now() + 30000;

const redirectUri = () => `${window.location.origin}/calendar`;

/**
 * Leaves for Google's own page. `quiet` asks Google to come straight back when the learner already allowed
 * Lango (used by Update); if it cannot, it comes back with an error and the screen offers the full sign-in.
 */
export function goToGoogle(quiet = false) {
  if (!calendarAvailable || typeof window === 'undefined') return;
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const state = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  try { sessionStorage.setItem(STATE_KEY, state); } catch {}
  const q = new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, redirect_uri: redirectUri(), response_type: 'token', scope: SCOPE, state, include_granted_scopes: 'false', ...(quiet ? { prompt: 'none' } : null) });
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
}

export type Return = { ok: true } | { ok: false; reason: 'denied' | 'again' | 'failed' };

/**
 * Called when /calendar opens: if Google just sent the learner back, takes the key out of the address (and
 * removes it from there at once, so it is not left in the history) and keeps it in memory. Null when this is
 * an ordinary visit. The answer is accepted only when it carries the random value this page sent.
 */
export function readReturn(): Return | null {
  // Read once per page load: the address is cleaned the first time, and the screen may ask twice.
  if (returned === undefined) returned = parseReturn();
  return returned;
}
/** The screen has dealt with the answer: opening it again later is an ordinary visit. */
export const returnHandled = () => { returned = null; };
let returned: Return | null | undefined;

function parseReturn(): Return | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash || !/(^|&)(access_token|error)=/.test(hash)) return null;
  const p = new URLSearchParams(hash);
  try { window.history.replaceState(null, '', window.location.pathname); } catch {}
  let sent = '';
  try { sent = sessionStorage.getItem(STATE_KEY) || ''; sessionStorage.removeItem(STATE_KEY); } catch {}
  if (!sent || p.get('state') !== sent) return { ok: false, reason: 'failed' };
  const err = p.get('error');
  if (err) return { ok: false, reason: err === 'access_denied' ? 'denied' : /required$/.test(err) ? 'again' : 'failed' };
  const value = p.get('access_token') || '';
  const secs = Number(p.get('expires_in')) || 0;
  if (!value || secs <= 0) return { ok: false, reason: 'failed' };
  // Google may grant less than was asked when the learner unticks the box.
  if (!(p.get('scope') || '').split(/[\s+]+/).includes(SCOPE)) return { ok: false, reason: 'denied' };
  token = { value, until: Date.now() + secs * 1000 };
  return { ok: true };
}

export class CalendarError extends Error {
  kind: 'key' | 'off' | 'network';
  constructor(kind: 'key' | 'off' | 'network') { super(kind); this.kind = kind; }
}

/**
 * The meetings from the start of today to two weeks ahead, from the learner's main calendar. One request,
 * asking only for the fields Lango uses (no descriptions, no guest names or addresses, no locations).
 */
export async function fetchMeetings(now = Date.now()): Promise<CalEvent[]> {
  if (!hasKey()) throw new CalendarError('key');
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  const q = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: from.toISOString(),
    timeMax: new Date(now + DAYS_AHEAD * DAY).toISOString(),
    maxResults: '250',
    fields: 'items(id,summary,status,eventType,start,end,hangoutLink,conferenceData/conferenceId,attendees(self,responseStatus))',
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, { headers: { Authorization: `Bearer ${token!.value}` }, signal: ctrl.signal });
    if (r.status === 401) { token = null; throw new CalendarError('key'); }
    if (r.status === 403) throw new CalendarError('off');
    if (!r.ok) throw new CalendarError('network');
    const body = await r.json();
    // An answer that is not a list of events is a failure, never "no meetings": the saved ones stay.
    if (!Array.isArray(body?.items)) throw new CalendarError('network');
    return fromGoogle(body.items);
  } catch (e) {
    throw e instanceof CalendarError ? e : new CalendarError('network');
  } finally {
    clearTimeout(timer);
  }
}

/** Disconnect: asks Google to cancel the key when one is still held. Access can also be removed in the Google account. */
export async function forgetKey() {
  const t = token;
  token = null;
  if (!t || typeof fetch === 'undefined') return;
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t.value)}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).catch(() => {});
}
