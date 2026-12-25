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
type View = {
  plan: PlanState; on: boolean; level: Level; daysLeft: number;
  /** false until the device's storage was read: show no plan before that, it would be a guess. */
  ready: boolean;
  /** The renewal date is in the future and the last payment went through, so it can be shown as a fact. */
  dateKnown: boolean;
};
const viewOf = (): View => {
  const now = Date.now();
  const s = state.server;
  return {
    plan: state, on: PAYWALL_ON, ready: loaded, level: PAYWALL_ON ? levelOf(state, now) : 'pro', daysLeft: trialDaysLeft(state, now),
    dateKnown: !!s?.pro && !!s.until && s.until > now && s.status !== 'past_due',
  };
};
let view: View = { plan: state, on: PAYWALL_ON, ready: false, level: PAYWALL_ON ? 'free' : 'pro', daysLeft: 0, dateKnown: false };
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
    const early = state.server !== undefined;
    state = { ...saved, ...state };
    const first = PAYWALL_ON && state.firstSeen == null;
    if (first) state = { ...state, firstSeen: Date.now() };
    if (first || early) persist();
    loaded = true;
    emit();
  })());
}

let newestAsk = 0;
/**
 * The server's answer about this account (null: no subscription, or signed out). `askedAt` is when the
 * question was sent: an answer to an older question never replaces the answer to a newer one. Coming back
 * from the payment page, the app's opening sync and the payment check run side by side, and the sync may
 * have been answered from before the payment was stored.
 */
export function notePlan(server: ServerPlan | null | undefined, askedAt = Date.now()) {
  if (server === undefined || askedAt < newestAsk) return;
  newestAsk = askedAt;
  const next = server ? { pro: !!server.pro, until: server.until, renews: server.renews, status: server.status } : null;
  const was = state.server;
  const same = was !== undefined && (next === null ? was === null : !!was && was.pro === next.pro && was.until === next.until && was.renews === next.renews && was.status === next.status);
  if (same) return;
  state = { ...state, server: next, checkedAt: Date.now() };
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
