// Practice reminders the learner chooses. Phones: local notifications scheduled on the device,
// only after the learner taps Save and allows notifications. Web: browsers cannot fire a
// notification while the page is closed, so the web offers a calendar file instead.
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { Reminder } from './types';
import { tr } from './i18n';

type NotificationsModule = typeof import('expo-notifications');
let mod: NotificationsModule | null | undefined;

/** The notifications module, or null on the web and on app builds made before it was added. */
export function notifications(): NotificationsModule | null {
  if (mod !== undefined) return mod;
  mod = null;
  if (Platform.OS === 'web') return null;
  try {
    // Builds made before reminders were added have no scheduler: say so instead of failing later.
    if (!requireOptionalNativeModule('ExpoNotificationScheduler')) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require('expo-notifications') as NotificationsModule;
  } catch {
    mod = null;
  }
  return mod;
}

export type ReminderSupport = 'notifications' | 'calendar' | 'update';

export function reminderSupport(): ReminderSupport {
  if (Platform.OS === 'web') return 'calendar';
  return notifications() ? 'notifications' : 'update';
}

let handlerSet = false;
export function showWhileOpen(n: NotificationsModule) {
  if (handlerSet) return;
  handlerSet = true;
  n.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

/** Asks for permission (only when the learner saves) and schedules one notification per chosen day. */
export async function scheduleReminder(hour: number, minute: number, days: number[], old?: Reminder | null): Promise<{ ok: true; reminder: Reminder } | { ok: false; reason: 'denied' | 'unsupported' | 'error' }> {
  const n = notifications();
  if (!n) return { ok: false, reason: 'unsupported' };
  try {
    let perm = await n.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain !== false) perm = await n.requestPermissionsAsync();
    if (!perm.granted) return { ok: false, reason: 'denied' };
    showWhileOpen(n);
    if (Platform.OS === 'android') {
      await n.setNotificationChannelAsync('practice', { name: tr('Practice reminders'), importance: n.AndroidImportance.DEFAULT });
    }
    await cancelReminder(old);
    const ids: string[] = [];
    for (const day of days) {
      ids.push(await n.scheduleNotificationAsync({
        content: { title: tr('Time to practice'), body: tr('Your 5-minute practice is ready. A few sentences out loud is enough.'), data: { type: 'practice', url: '/learn' } },
        // Weekday 1 is Sunday.
        trigger: { type: n.SchedulableTriggerInputTypes.WEEKLY, weekday: day + 1, hour, minute, channelId: 'practice' },
      }));
    }
    return { ok: true, reminder: { hour, minute, days, ids, createdAt: Date.now() } };
  } catch (e) {
    console.warn('reminder failed', e);
    return { ok: false, reason: 'error' };
  }
}

export async function cancelReminder(r?: Reminder | null) {
  const n = notifications();
  if (!n || !r?.ids?.length) return;
  await Promise.all(r.ids.map((id) => n.cancelScheduledNotificationAsync(id).catch(() => {})));
}

const ICS_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const pad = (n: number) => String(n).padStart(2, '0');

/** A repeating calendar event the learner can add to any calendar app (web). */
/** Calendar text values escape backslashes, commas, semicolons and line breaks. */
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');

export function calendarFile(hour: number, minute: number, days: number[], url: string) {
  const now = new Date();
  // The first event falls on a chosen day: calendars treat the start as one of the repeats.
  let start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
  for (let i = 0; i < 8 && (start <= now || !days.includes(start.getDay())); i++) {
    start = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1, hour, minute);
  }
  const stamp = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const end = new Date(start.getTime() + 10 * 60 * 1000);
  const utc = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lango AI//Practice reminder//EN',
    'BEGIN:VEVENT',
    `UID:lango-${Date.now()}@lango-ai`,
    `DTSTAMP:${utc}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${days.map((d) => ICS_DAYS[d]).join(',')}`,
    `SUMMARY:${icsText(tr('Practice speaking with Lango'))}`,
    `DESCRIPTION:${icsText(`${tr('A few minutes of speaking keeps your streak going.')} ${url}`)}`,
    `URL:${url}`,
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(tr('Time to practice'))}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/** Web: saves the calendar file through the browser's own download. */
export function downloadCalendar(ics: string) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  const blob = new Blob([ics], { type: 'text/calendar' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'lango-practice.ics';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  return true;
}
