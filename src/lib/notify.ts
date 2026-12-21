// Notification rules that do not depend on the phone: where a tapped notification leads, quiet hours,
// when the daily and weekly reports are due, and what they say. Pure, so the unit tests run it directly.
// The scheduler and push token code that uses these rules is in notifications.ts.
import type { NotifyPrefs } from './types';

export type NotifyKind = 'daily' | 'weekly' | 'practice' | 'mistake' | 'vocabulary' | 'achievement';
export const NOTIFY_KINDS: NotifyKind[] = ['daily', 'weekly', 'practice', 'mistake', 'vocabulary', 'achievement'];

/** What a notification carries in its data, set by the app or by the server. */
export type NotifyData = { type?: string; skillId?: string; sessionId?: string; day?: number; url?: string };

/** What the app knows exists right now, so a notification never opens something that was deleted. */
export type Exists = { skill: (id: string) => boolean; session: (id: string) => boolean };

export const DEFAULT_PREFS: Required<Omit<NotifyPrefs, 'scheduled'>> = {
  daily: false,
  weekly: false,
  practice: false,
  achievements: false,
  hour: 20,
  minute: 0,
  quietStart: 22,
  quietEnd: 8,
};

export const prefsOf = (p?: NotifyPrefs | null) => ({ ...DEFAULT_PREFS, ...(p || {}) });

/** The screen a tapped notification opens. Falls back to a safe screen when its target is gone. */
export function routeFor(raw: unknown, exists: Exists): string {
  const d = (raw && typeof raw === 'object' ? raw : {}) as NotifyData;
  const skill = typeof d.skillId === 'string' && d.skillId && exists.skill(d.skillId) ? d.skillId : null;
  switch (d.type) {
    case 'daily':
      return typeof d.day === 'number' && Number.isFinite(d.day) ? `/daily?day=${Math.round(d.day)}` : '/daily';
    case 'weekly':
      return '/weekly';
    case 'practice':
      return skill ? `/skill?id=${encodeURIComponent(skill)}` : '/learn';
    case 'mistake':
      if (skill) return `/skill?id=${encodeURIComponent(skill)}`;
      if (typeof d.sessionId === 'string' && exists.session(d.sessionId)) return `/session/${encodeURIComponent(d.sessionId)}`;
      return '/learn';
    case 'vocabulary':
      return skill ? `/skill?id=${encodeURIComponent(skill)}` : '/records';
    case 'achievement':
      return skill ? `/skill?id=${encodeURIComponent(skill)}` : '/records';
    default:
      // Reminders scheduled by older versions carry a url to a screen of the app.
      if (typeof d.url === 'string' && /^\/[a-z/[\]-]*$/i.test(d.url)) return d.url;
      return '/practice';
  }
}

/** Whether a time of day falls inside quiet hours. Quiet hours may cross midnight (22 to 8). Equal start and end means none. */
export function inQuiet(hour: number, minute: number, quietStart: number, quietEnd: number): boolean {
  if (quietStart === quietEnd) return false;
  const t = hour + minute / 60;
  return quietStart < quietEnd ? t >= quietStart && t < quietEnd : t >= quietStart || t < quietEnd;
}

/** The chosen time, moved to the end of quiet hours when it falls inside them. */
export function deliveryTime(p: NotifyPrefs | null | undefined): { hour: number; minute: number } {
  const q = prefsOf(p);
  return inQuiet(q.hour, q.minute, q.quietStart, q.quietEnd) ? { hour: q.quietEnd, minute: 0 } : { hour: q.hour, minute: q.minute };
}

/**
 * When today's daily report should arrive: today at the chosen time, only if something was spoken
 * today and that time is still ahead. Null means no daily report today.
 */
export function dailyAt(now: number, wordsToday: number, p: NotifyPrefs | null | undefined): number | null {
  const q = prefsOf(p);
  if (!q.daily || wordsToday <= 0) return null;
  const { hour, minute } = deliveryTime(p);
  const d = new Date(now);
  d.setHours(hour, minute, 0, 0);
  // Moved out of evening quiet hours to their end the next morning (chosen 23:00, quiet 22 to 8: 8:00 tomorrow).
  if (hour < q.hour) d.setDate(d.getDate() + 1);
  return d.getTime() > now ? d.getTime() : null;
}

/** The next Sunday (today counts if the time is still ahead) at the chosen time: when the weekly report is due. */
export function weeklyAt(now: number, p: NotifyPrefs | null | undefined): number | null {
  if (!prefsOf(p).weekly) return null;
  const { hour, minute } = deliveryTime(p);
  const d = new Date(now);
  d.setHours(hour, minute, 0, 0);
  const ahead = (7 - d.getDay()) % 7;
  d.setDate(d.getDate() + ahead);
  if (d.getTime() <= now) d.setDate(d.getDate() + 7);
  return d.getTime();
}

/** Text of the daily report notification, in English with {vars} for tr(). Only real numbers. */
export function dailyText(words: number, sessions: number): { title: string; body: string; vars: Record<string, number> } {
  return {
    title: words === 1 ? '1 word today!' : '{words} words today!',
    body: sessions === 1 ? 'Your daily report is ready. See what you worked on today.' : 'Your daily report is ready: {sessions} sessions. See what you worked on today.',
    vars: { words, sessions },
  };
}

export const weeklyText = { title: 'Your weekly report is ready', body: 'See how your speaking changed this week.' };
