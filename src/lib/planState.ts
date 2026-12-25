// The subscription as this device knows it. Read from the device's own storage when the app opens (no
// network): the server's word arrives with the account sync that already runs for signed-in people, after a
// payment, and when the Pro page asks. Nothing here calls the server by itself.
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PAYWALL_SETTING, allowed, levelOf, recordingsToday, trialDaysLeft, type Feature, type Level, type PlanState, type ServerPlan } from './plan';
import type { Session } from './types';

/**
 * Payment runs on the website (Stripe). The phone store apps would need Apple's and Google's own purchase
 * systems, which are not built, so there the paywall stays off and nothing is locked.
 */
export const PAYWALL_ON = PAYWALL_SETTING && Platform.OS === 'web';

const KEY = 'lango:pro';
let state: PlanState = {};
let loaded = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
// What usePlan hands out, worked out when something changes (not while a screen is drawing). The gates
// below read the clock themselves, so free days that end while the app is open still end.
type View = { plan: PlanState; on: boolean; level: Level; daysLeft: number };
const viewOf = (): View => {
  const now = Date.now();
  return { plan: state, on: PAYWALL_ON, level: PAYWALL_ON ? levelOf(state, now) : 'pro', daysLeft: trialDaysLeft(state, now) };
};
let view: View = { plan: state, on: PAYWALL_ON, level: 'pro', daysLeft: 0 };
const emit = () => { view = viewOf(); listeners.forEach((l) => l()); };
const persist = () => { AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {}); };

export function loadPlan(): Promise<void> {
  if (loaded) return Promise.resolve();
  return (loading ??= (async () => {
    let saved: PlanState = {};
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) saved = JSON.parse(raw) || {};
    } catch {}
    // Whatever the server said while this was loading wins over the saved copy.
    state = { ...saved, ...state };
    if (PAYWALL_ON && state.firstSeen == null) { state = { ...state, firstSeen: Date.now() }; persist(); }
    loaded = true;
    emit();
  })());
}

/** The server's answer about this account (null: no subscription, or signed out). */
export function notePlan(server: ServerPlan | null | undefined) {
  if (server === undefined) return;
  state = { ...state, server: server ? { pro: !!server.pro, until: server.until, renews: server.renews, status: server.status } : null, checkedAt: Date.now() };
  if (loaded) persist();
  emit();
}

export const getPlan = () => state;
export const currentLevel = (now = Date.now()): Level => (PAYWALL_ON ? levelOf(state, now) : 'pro');

const sub = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snap = () => view;

export function usePlan(): View {
  useEffect(() => { loadPlan(); }, []);
  return useSyncExternalStore(sub, snap, snap);
}

/**
 * Call inside the tap that starts a paid feature. True: go on. False: the caller opens the Pro page.
 * With the paywall off this is always true. It waits for nothing, so the microphone can still open inside the tap.
 */
export function mayUse(feature: Feature, sessions: Pick<Session, 'createdAt' | 'source' | 'live'>[] = []): boolean {
  // Not read from storage yet (the first instant after the app opens): never lock on a guess.
  if (!PAYWALL_ON || !loaded) return true;
  const now = Date.now();
  const level = levelOf(state, now);
  return allowed(feature, level, feature === 'record' && level === 'free' ? recordingsToday(sessions, now) : 0);
}
