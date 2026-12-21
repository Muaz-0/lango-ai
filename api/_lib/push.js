// Push notification rules for the server. Pure (no network, no storage), so the unit tests run them.
// Delivery itself is in api/push.js and is switched off unless PUSH_NOTIFICATIONS_ENABLED=true.

/** Expo push tokens look like ExponentPushToken[xxxxxxxx]. Anything else is refused. */
export function validToken(t) {
  return typeof t === 'string' && t.length <= 200 && /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,}\]$/.test(t);
}

const hour = (v, d) => (Number.isInteger(v) && v >= 0 && v <= 23 ? v : d);
const minute = (v, d) => (Number.isInteger(v) && v >= 0 && v <= 59 ? v : d);

/** Only the known choices, with safe defaults. Everything is off unless the app said on. */
export function cleanPrefs(p) {
  const o = p && typeof p === 'object' ? p : {};
  return {
    daily: o.daily === true,
    weekly: o.weekly === true,
    practice: o.practice === true,
    achievements: o.achievements === true,
    hour: hour(o.hour, 20),
    minute: minute(o.minute, 0),
    quietStart: hour(o.quietStart, 22),
    quietEnd: hour(o.quietEnd, 8),
  };
}

export function inQuiet(h, m, start, end) {
  if (start === end) return false;
  const t = h + m / 60;
  return start < end ? t >= start && t < end : t >= start || t < end;
}

/** The device's local time, from its offset in minutes as Date.getTimezoneOffset() reports it. */
export function localTime(nowUtc, tzOffset) {
  const off = Number.isFinite(tzOffset) && Math.abs(tzOffset) <= 14 * 60 ? tzOffset : 0;
  const d = new Date(nowUtc - off * 60000);
  return { hour: d.getUTCHours(), minute: d.getUTCMinutes(), day: d.getUTCDay(), date: d.toISOString().slice(0, 10) };
}

/**
 * Whether a registered device should get the weekly report in the run that happens at `nowUtc`.
 * The run is expected every 15 minutes; a device is due in the run that falls in its chosen quarter
 * hour on Sunday, outside quiet hours, and at most once per local date.
 */
export function dueWeekly(rec, nowUtc) {
  const p = cleanPrefs(rec?.prefs);
  if (!p.weekly) return false;
  const t = localTime(nowUtc, rec?.tzOffset);
  if (t.day !== 0 || rec?.lastWeekly === t.date) return false;
  if (inQuiet(t.hour, t.minute, p.quietStart, p.quietEnd)) return false;
  const want = inQuiet(p.hour, p.minute, p.quietStart, p.quietEnd) ? { hour: p.quietEnd, minute: 0 } : { hour: p.hour, minute: p.minute };
  return t.hour === want.hour && Math.floor(t.minute / 15) === Math.floor(want.minute / 15);
}

/** One Expo push message. Text never contains numbers the server cannot prove. */
export function message(token, kind, extra = {}) {
  const base = {
    weekly: { title: 'Your weekly report is ready', body: 'See how your speaking changed this week.', data: { type: 'weekly' } },
    practice: { title: 'Your 5-minute practice is ready', body: 'A few sentences out loud is enough.', data: { type: 'practice' } },
  }[kind] || { title: 'Lango', body: '', data: {} };
  return { to: token, sound: 'default', channelId: 'reports', ...base, ...extra, data: { ...base.data, ...(extra.data || {}) } };
}

export function chunks(list, size = 100) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Tokens Expo says are no longer valid (app removed, token replaced): they are deleted. */
export function deadTokens(messages, tickets) {
  const out = [];
  (tickets || []).forEach((t, i) => {
    if (t && t.status === 'error' && t.details?.error === 'DeviceNotRegistered' && messages[i]) out.push(messages[i].to);
  });
  return out;
}

/** Delivery is on only when the environment says exactly "true". */
export const deliveryEnabled = (envValue) => envValue === 'true';
