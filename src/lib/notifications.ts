// Notifications on the phone: permission, the daily and weekly reports scheduled on this device,
// push token registration, and opening the right screen when a notification is tapped.
//
// Two kinds of delivery:
// - Local: scheduled by the app on the learner's own phone, only for categories they turned on, with
//   numbers from their own saved data. Nothing leaves the phone.
// - Push: sent by the server. Turned OFF unless the build sets EXPO_PUBLIC_PUSH_NOTIFICATIONS_ENABLED=true
//   (and the server sets PUSH_NOTIFICATIONS_ENABLED=true). With it off, no push token is requested or sent.
//   See docs/NOTIFICATIONS.md for what is needed before launch.
import { useEffect, useRef } from 'react';
import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { notifications, showWhileOpen } from './reminders';
import { apiPost, hasApi } from './api';
import { dailyAt, dailyText, prefsOf, routeFor, weeklyAt, weeklyText, type Exists } from './notify';
import { tr } from './i18n';
import type { NotifyPrefs } from './types';

/** Push delivery from the server. Off by default; switching it on is a release step (docs/NOTIFICATIONS.md). */
export const PUSH_ENABLED = process.env.EXPO_PUBLIC_PUSH_NOTIFICATIONS_ENABLED === 'true';
const TOKEN_KEY = 'lango:push-token';
/** The report notifications scheduled on this device and what they were scheduled for. Device-only, never synced. */
const SCHEDULED_KEY = 'lango:notify-scheduled';
const CHANNEL = 'reports';

export type Permission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/** Where notification permission stands now. Asks nothing. */
export async function permission(): Promise<Permission> {
  const n = notifications();
  if (!n) return 'unsupported';
  try {
    const p = await n.getPermissionsAsync();
    if (p.granted) return 'granted';
    return p.canAskAgain === false || p.status === 'denied' ? 'denied' : 'undetermined';
  } catch {
    return 'unsupported';
  }
}

/** Asks once, only after the learner turned a category on. Denied keeps the rest of Lango working as before. */
export async function askPermission(): Promise<Permission> {
  const n = notifications();
  if (!n) return 'unsupported';
  try {
    let p = await n.getPermissionsAsync();
    if (!p.granted && p.canAskAgain !== false) p = await n.requestPermissionsAsync();
    return p.granted ? 'granted' : 'denied';
  } catch {
    return 'unsupported';
  }
}

export const openSystemSettings = () => Linking.openSettings().catch(() => {});

type Scheduled = { ids: string[]; sig: string };
async function readScheduled(): Promise<Scheduled> {
  try {
    const raw = await AsyncStorage.getItem(SCHEDULED_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && Array.isArray(v.ids) ? { ids: v.ids, sig: String(v.sig || '') } : { ids: [], sig: '' };
  } catch {
    return { ids: [], sig: '' };
  }
}

/**
 * Keeps this device's scheduled reports in step: today's daily report (only when something was spoken
 * today, with today's real numbers) and the coming Sunday's weekly report. Does nothing when the choices,
 * the day and today's numbers are the same as last time, so opening the app does not reschedule.
 */
export async function refreshReports(prefs: NotifyPrefs | undefined, today: { day: number; words: number; sessions: number }, now = Date.now()): Promise<void> {
  const n = notifications();
  if (!n) return;
  const q = prefsOf(prefs);
  const sig = JSON.stringify([q, today]);
  const old = await readScheduled();
  if (old.sig === sig) return;
  const ids = await scheduleReports(n, q, today, old.ids, now);
  await AsyncStorage.setItem(SCHEDULED_KEY, JSON.stringify({ ids, sig })).catch(() => {});
}

async function scheduleReports(n: NonNullable<ReturnType<typeof notifications>>, prefs: NotifyPrefs, today: { words: number; sessions: number }, old: string[], now: number): Promise<string[]> {
  await Promise.all(old.map((id) => n.cancelScheduledNotificationAsync(id).catch(() => {})));
  const q = prefsOf(prefs);
  if (!q.daily && !q.weekly) return [];
  if ((await permission()) !== 'granted') return [];
  showWhileOpen(n);
  try {
    if (Platform.OS === 'android') await n.setNotificationChannelAsync(CHANNEL, { name: tr('Reports'), importance: n.AndroidImportance.DEFAULT });
    const ids: string[] = [];
    const d = dailyAt(now, today.words, prefs);
    if (d) {
      const txt = dailyText(today.words, today.sessions);
      ids.push(await n.scheduleNotificationAsync({
        content: { title: tr(txt.title, txt.vars), body: tr(txt.body, txt.vars), data: { type: 'daily', day: now } },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: d, channelId: CHANNEL },
      }));
    }
    const w = weeklyAt(now, prefs);
    if (w) {
      ids.push(await n.scheduleNotificationAsync({
        content: { title: tr(weeklyText.title), body: tr(weeklyText.body), data: { type: 'weekly' } },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: w, channelId: CHANNEL },
      }));
    }
    return ids;
  } catch (e) {
    console.warn('report scheduling failed', e);
    return [];
  }
}


/** A milestone the learner really reached (for example a mistake mastered). Shown once, right away. */
export async function notifyAchievement(prefs: NotifyPrefs | undefined, title: string, body: string, skillId?: string) {
  const n = notifications();
  if (!n || !prefsOf(prefs).achievements || (await permission()) !== 'granted') return;
  showWhileOpen(n);
  try {
    await n.scheduleNotificationAsync({ content: { title, body, data: { type: 'achievement', skillId } }, trigger: null });
  } catch {}
}

export type PushResult = { status: 'disabled' | 'unsupported' | 'denied' | 'registered' | 'error' };

/**
 * Gets this device's Expo push token and tells the server, only when push delivery is switched on for
 * this build and permission is granted. The token is kept so a changed token is sent again.
 */
export async function registerPush(prefs: NotifyPrefs | undefined): Promise<PushResult> {
  if (!PUSH_ENABLED) return { status: 'disabled' };
  const n = notifications();
  if (!n || !hasApi) return { status: 'unsupported' };
  if ((await permission()) !== 'granted') return { status: 'denied' };
  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data: token } = await n.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await sendToken(token, prefs);
    return { status: 'registered' };
  } catch (e) {
    console.warn('push registration failed', e);
    return { status: 'error' };
  }
}

async function sendToken(token: string, prefs: NotifyPrefs | undefined) {
  const q = prefsOf(prefs);
  await apiPost('/api/push', {
    action: 'register',
    token,
    platform: Platform.OS,
    tzOffset: new Date().getTimezoneOffset(),
    prefs: { daily: q.daily, weekly: q.weekly, practice: q.practice, achievements: q.achievements, hour: q.hour, minute: q.minute, quietStart: q.quietStart, quietEnd: q.quietEnd },
  }, 15000);
  await AsyncStorage.setItem(TOKEN_KEY, token).catch(() => {});
}

/** Removes this device from push delivery (notifications turned off, or the account erased). */
export async function unregisterPush(): Promise<void> {
  const token = await AsyncStorage.getItem(TOKEN_KEY).catch(() => null);
  if (!token) return;
  await AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});
  if (!PUSH_ENABLED || !hasApi) return;
  await apiPost('/api/push', { action: 'unregister', token }, 15000).catch(() => {});
}

/**
 * Opens the right screen when a notification is tapped, including the one that opened the app.
 * Content that no longer exists (a deleted session) falls back to a safe screen.
 */
export function useNotificationRouting(exists: Exists, ready: boolean, prefs: NotifyPrefs | undefined) {
  const router = useRouter();
  // Read when a tap or a new token arrives, so the listeners never use stale data.
  const latest = useRef({ exists, prefs });
  useEffect(() => { latest.current = { exists, prefs }; });
  useEffect(() => {
    if (!ready) return;
    const n = notifications();
    if (!n) return;
    const go = (data: unknown) => {
      try { router.push(routeFor(data, latest.current.exists) as never); } catch {}
    };
    let handled: string | null = null;
    const first = n.getLastNotificationResponse();
    if (first) {
      handled = first.notification.request.identifier;
      go(first.notification.request.content.data);
      n.clearLastNotificationResponse?.();
    }
    const sub = n.addNotificationResponseReceivedListener((r) => {
      if (r.notification.request.identifier === handled) return;
      go(r.notification.request.content.data);
    });
    // Tokens can change (reinstall, restore). Send the new one, only when push is switched on.
    const tokenSub = PUSH_ENABLED ? n.addPushTokenListener(() => { registerPush(latest.current.prefs).catch(() => {}); }) : null;
    return () => { sub.remove(); tokenSub?.remove(); };
  }, [ready, router]);
}
