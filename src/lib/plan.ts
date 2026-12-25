// Lango Pro: what is free, what is paid, and what one person may do right now. Pure and unit tested.
// Everything that decides the offer is in this file, so the price or the free allowance can be changed in
// one place. The server charges the same price (api/_lib/billing.js reads the same setting).
import type { Session } from './types';

const num = (v: string | undefined, fallback: number, max: number) => {
  const n = Number(v);
  return v != null && v !== '' && Number.isFinite(n) && n >= 0 && n <= max ? n : fallback;
};

/** Price for one month, in US dollars. Change EXPO_PUBLIC_PRO_PRICE_USD to change it everywhere. */
export const PRICE_USD = num(process.env.EXPO_PUBLIC_PRO_PRICE_USD, 20, 500) || 20;
/** Days of everything, free and without a card, counted from the first day the app is used. 0 turns it off. */
export const TRIAL_DAYS = Math.floor(num(process.env.EXPO_PUBLIC_PRO_TRIAL_DAYS, 7, 90));
/** Recordings a day on the free plan. Practising your own mistakes is never counted. */
// Both limits are checked on the device only. The server does not count yet (see docs/SUBSCRIPTION.md).
export const FREE_RECORDINGS_PER_DAY = 3;
/** The paywall is off unless this is "on": until then nothing is locked and nothing about Pro is shown. */
export const PAYWALL_SETTING = process.env.EXPO_PUBLIC_PAYWALL === 'on';

export const priceLabel = (usd = PRICE_USD) => `$${Number.isInteger(usd) ? usd : usd.toFixed(2)}`;

/** What Pro unlocks. `record` is counted per day on the free plan; the others are Pro only. */
export type Feature = 'record' | 'call' | 'live';

/** What the server last said about this account's subscription. */
export type ServerPlan = {
  pro: boolean;
  /** When the paid time ends (ms). */
  until?: number;
  /** false once the person cancelled: Pro stays until `until`, then stops. */
  renews?: boolean;
  status?: string;
};

/** Kept on the device. Every field is optional so an older copy still loads. */
export type PlanState = {
  /** First day this device saw the paywall: the free days count from here. */
  firstSeen?: number;
  server?: ServerPlan | null;
  /** When `server` was last heard from. */
  checkedAt?: number;
};

const DAY = 86400000;
/** A phone that was offline when the month renewed keeps Pro this long before it has to ask again. */
export const GRACE_MS = 3 * DAY;

export type Level = 'pro' | 'trial' | 'free';

export function levelOf(plan: PlanState | null | undefined, now: number): Level {
  const s = plan?.server;
  if (s?.pro && (s.until == null || s.until + GRACE_MS > now)) return 'pro';
  if (TRIAL_DAYS > 0 && plan?.firstSeen != null && now - plan.firstSeen < TRIAL_DAYS * DAY) return 'trial';
  return 'free';
}

/** Whole free days left, at least 1 while the free days run, 0 after. */
export function trialDaysLeft(plan: PlanState | null | undefined, now: number): number {
  if (TRIAL_DAYS <= 0 || plan?.firstSeen == null) return 0;
  const left = plan.firstSeen + TRIAL_DAYS * DAY - now;
  return left > 0 ? Math.ceil(left / DAY) : 0;
}

/**
 * Voice recordings made today (the Record button and a presentation; not what the Live Coach heard, not
 * practice answers). Sessions are stored newest first, so this stops at the
 * first one from before today. Call it on a tap, not during render.
 */
export function recordingsToday(sessions: Pick<Session, 'createdAt' | 'source' | 'live'>[], now: number): number {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  let n = 0;
  for (const s of sessions) {
    if (s.createdAt < start) break;
    if (s.source === 'voice' && !s.live) n++;
  }
  return n;
}

/** May this person use the feature now? `usedToday` only matters for `record`. */
export function allowed(feature: Feature, level: Level, usedToday = 0): boolean {
  if (level !== 'free') return true;
  return feature === 'record' && usedToday < FREE_RECORDINGS_PER_DAY;
}
