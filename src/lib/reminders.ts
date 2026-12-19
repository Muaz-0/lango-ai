// Practice reminders. On phones they are local notifications scheduled on the device: no server and no
// push service. A reminder only counts as set when the phone lists it as scheduled. On the web, and on
// app builds made before reminders were added, nothing can be scheduled, so Lango offers a calendar
// event instead and says the person has to save it there.
import { Linking, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type Lib = typeof import('expo-notifications');

let cached: Lib | null | undefined;
/** The notifications library, only when this app build includes it. */
function lib(): Lib | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS === 'web' || !requireOptionalNativeModule('ExpoNotificationScheduler')) return cached;
  try {
    // Loaded only on builds that include it, so older app builds keep working.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('expo-notifications') as Lib;
  } catch {}
  return cached;
}

/** True when this device can schedule a reminder itself. */
export const canSchedule = () => lib() != null;

const CHANNEL = 'practice-reminders';

export type ScheduleResult =
  | { ok: true; id: string }
  | { ok: false; reason: 'unsupported' | 'denied' | 'past' | 'failed' };

/** Schedules one reminder. Resolves ok only when the phone confirms it is in its schedule. */
export async function scheduleReminder(at: Date, title: string, body: string, url: string): Promise<ScheduleResult> {
  const N = lib();
  if (!N) return { ok: false, reason: 'unsupported' };
  if (at.getTime() <= Date.now() + 60_000) return { ok: false, reason: 'past' };
  try {
    let perm = await N.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await N.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
    if (!perm.granted) return { ok: false, reason: 'denied' };
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync(CHANNEL, { name: 'Practice reminders', importance: N.AndroidImportance.DEFAULT });
    }
    const id = await N.scheduleNotificationAsync({
      content: { title, body, data: { url } },
      trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
    const pending = await N.getAllScheduledNotificationsAsync();
    return pending.some((n) => n.identifier === id) ? { ok: true, id } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function cancelReminder(id: string) {
  const N = lib();
  if (!N) return;
  await N.cancelScheduledNotificationAsync(id).catch(() => {});
}

/** True while the phone still holds this reminder (not yet shown, not removed). */
export async function isPending(id: string): Promise<boolean> {
  const N = lib();
  if (!N) return false;
  try {
    return (await N.getAllScheduledNotificationsAsync()).some((n) => n.identifier === id);
  } catch {
    return false;
  }
}

export function openNotificationSettings() {
  Linking.openSettings().catch(() => {});
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** A Google Calendar event to save by hand, for devices that cannot schedule a reminder themselves. */
export function calendarLink(at: Date, title: string, details: string, minutes = 15) {
  const end = new Date(at.getTime() + minutes * 60_000);
  const q = `action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${stamp(at)}/${stamp(end)}&details=${encodeURIComponent(details)}`;
  return `https://calendar.google.com/calendar/render?${q}`;
}

export function openCalendar(at: Date, title: string, details: string) {
  Linking.openURL(calendarLink(at, title, details)).catch(() => {});
}

/**
 * Opens the screen a tapped reminder points at, including the tap that launched the app.
 * Returns a function that stops listening.
 */
export function onReminderTap(open: (url: string) => void): () => void {
  const N = lib();
  if (!N) return () => {};
  // Show a reminder that arrives while Lango is open, too.
  N.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  const go = (data: unknown) => {
    const url = (data as { url?: unknown } | undefined)?.url;
    if (typeof url === 'string' && url.startsWith('/')) open(url);
  };
  N.getLastNotificationResponseAsync()
    .then((r) => {
      if (r) {
        go(r.notification.request.content.data);
        N.clearLastNotificationResponseAsync?.().catch(() => {});
      }
    })
    .catch(() => {});
  const sub = N.addNotificationResponseReceivedListener((r) => go(r.notification.request.content.data));
  return () => sub.remove();
}
