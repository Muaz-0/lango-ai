// Optional account: once signed in, practice history follows the learner to other devices.
// Without an account everything keeps working on this device, exactly as before.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FriendlyError, apiPost } from './api';
import { useStore } from './store';
import { forUpload as uploadBase, mergeData as mergeBase, type SyncData as SyncBase } from './syncMerge';
import { learningForUpload, mergeLearning } from './skills';
import type { Learning } from './types';
import { loadPlan, notePlan } from './planState';
import type { ServerPlan } from './plan';
import { getLang } from './i18n';

// The learning profile travels with the rest; its recordings stay on the device like every other recording.
type SyncData = SyncBase & { learning?: Learning };
const forUpload = (d: SyncData): SyncData => ({ ...uploadBase(d), ...(d.learning ? { learning: learningForUpload(d.learning) } : null) });
const mergeData = (local: SyncData, remote: SyncData | null): SyncData => ({ ...mergeBase(local, remote), learning: mergeLearning(local.learning, remote?.learning) });

const KEY = 'lango:account';
export type Account = { email: string; token: string; syncedAt?: number };

let account: Account | null = null;
let loaded = false;
let syncing = false;
let lastError = '';
const listeners = new Set<() => void>();
// What useAccount hands out: a new object at every change, so React sees it (reading the variables above
// directly inside a component is cached once by the React Compiler and would never update).
type AccountState = { account: Account | null; loaded: boolean; syncing: boolean; error: string };
let now: AccountState = { account, loaded, syncing, error: lastError };
const notify = () => {
  now = { account, loaded, syncing, error: lastError };
  listeners.forEach((l) => l());
};
const onAccount = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const accountSnapshot = () => now;

async function load() {
  if (loaded) return account;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    account = raw ? JSON.parse(raw) : null;
  } catch {
    account = null;
  }
  loaded = true;
  notify();
  return account;
}

async function save(a: Account | null) {
  account = a;
  try {
    if (a) await AsyncStorage.setItem(KEY, JSON.stringify(a));
    else await AsyncStorage.removeItem(KEY);
  } catch {}
  notify();
}

export function useAccount() {
  useEffect(() => { load(); }, []);
  return useSyncExternalStore(onAccount, accountSnapshot, accountSnapshot);
}

/** Signs up or in. The caller then merges this device's data with the account (see SyncAgent). */
export async function signIn(mode: 'signup' | 'login', email: string, password: string) {
  const r = await apiPost<{ token: string; email: string }>('/api/account', { action: mode, email, password }, 30000);
  await save({ email: r.email, token: r.token });
  return r;
}

/** Signs out. The history stays on this device. */
export async function signOut() {
  await save(null);
  // The subscription belongs to the account, not to the device.
  notePlan(null);
}

/* Lango Pro. Each of these follows a tap (or the return from the payment page that a tap opened). */

/** The address of Stripe's payment page for this account. */
export async function proCheckout(): Promise<string> {
  if (!account) throw new FriendlyError('Please sign in again.', 'signed_out');
  const r = await apiPost<{ url: string }>('/api/account', { action: 'checkout', token: account.token, email: account.email, lang: getLang() }, 30000);
  return r.url;
}

/** The address of Stripe's page to change the card or cancel. */
export async function proPortal(): Promise<string> {
  if (!account) throw new FriendlyError('Please sign in again.', 'signed_out');
  const r = await apiPost<{ url: string }>('/api/account', { action: 'portal', token: account.token }, 30000);
  return r.url;
}

/** Back from the payment page: asks the server whether that payment went through. True when Pro is on. */
export async function proConfirm(session: string): Promise<boolean> {
  await load();
  if (!account) throw new FriendlyError('Please sign in again.', 'signed_out');
  const asked = Date.now();
  const r = await apiPost<{ plan: ServerPlan | null }>('/api/account', { action: 'confirm', token: account.token, session }, 30000, { retry: true });
  notePlan(r.plan, asked);
  return !!r.plan?.pro;
}

/** "Check again" on the Pro page. */
export async function proRefresh(): Promise<boolean> {
  if (!account) return false;
  const asked = Date.now();
  const r = await apiPost<{ plan: ServerPlan | null }>('/api/account', { action: 'plan', token: account.token }, 20000, { retry: true });
  notePlan(r.plan, asked);
  return !!r.plan?.pro;
}

/** Deletes the account and everything stored with it. This device keeps its own copy. */
export async function deleteAccount() {
  if (!account) return;
  await apiPost('/api/account', { action: 'delete', token: account.token }, 20000);
  await save(null);
  notePlan(null);
}

/** Pulls the account's data, merges it with this device's, and returns the result to store. */
async function syncOnce(local: SyncData): Promise<SyncData | null> {
  const a = account;
  if (!a || syncing) return null;
  syncing = true;
  lastError = '';
  notify();
  try {
    const asked = Date.now();
    const pulled = await apiPost<{ data: SyncData | null; plan?: ServerPlan | null }>('/api/account', { action: 'pull', token: a.token }, 30000);
    notePlan(pulled.plan, asked);
    const merged = mergeData(local, pulled.data);
    await apiPost('/api/account', { action: 'push', token: a.token, data: forUpload(merged) }, 30000);
    await save({ ...a, syncedAt: Date.now() });
    return merged;
  } catch (e) {
    lastError = e instanceof FriendlyError ? e.message : 'Could not sync right now.';
    // A sign-in that expired: sign out quietly, the data stays here.
    if (e instanceof FriendlyError && e.code === 'signed_out') await save(null);
    return null;
  } finally {
    syncing = false;
    notify();
  }
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;
let lastPushed = '';

/**
 * Keeps the account in step: a full merge when the app opens or the learner signs in, then a
 * quiet upload a few seconds after anything changes. Renders nothing.
 */
export function SyncAgent() {
  const { ready, profile, sessions, mastery, learning, replaceData } = useStore();
  const { account: a } = useAccount();
  const merged = useRef<string | null>(null);
  // The subscription as this device last knew it, from its own storage (no network).
  useEffect(() => { loadPlan(); }, []);
  const data = { profile, sessions, mastery, learning };
  const dataRef = useRef(data);
  useEffect(() => { dataRef.current = data; });
  const rest = useRef({ profile, sessions, mastery });

  // Full merge once per sign-in.
  useEffect(() => {
    if (!ready || !a || merged.current === a.token) return;
    merged.current = a.token;
    syncOnce(dataRef.current).then((m) => {
      if (m) {
        lastPushed = JSON.stringify(forUpload(m));
        replaceData(m);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, a?.token]);

  // Later changes: upload a few seconds after the learner stops changing things.
  useEffect(() => {
    // Never upload an empty device (just erased, or not set up yet) over the account's copy.
    if (!ready || !a || merged.current !== a.token || !profile) return;
    if (pushTimer) clearTimeout(pushTimer);
    // Practice answers change only the learning profile, several times a minute. Wait for the learner to
    // finish before uploading the account again; nothing is lost if the app closes first, because the next
    // open merges both copies.
    const onlyLearning = rest.current.profile === profile && rest.current.sessions === sessions && rest.current.mastery === mastery;
    rest.current = { profile, sessions, mastery };
    pushTimer = setTimeout(async () => {
      const body = forUpload(dataRef.current);
      const json = JSON.stringify(body);
      if (json === lastPushed || !account) return;
      try {
        await apiPost('/api/account', { action: 'push', token: account.token, data: body }, 30000);
        lastPushed = json;
        await save({ ...account, syncedAt: Date.now() });
      } catch (e) {
        lastError = e instanceof FriendlyError ? e.message : 'Could not sync right now.';
        notify();
      }
    }, onlyLearning ? 45000 : 4000);
    return () => { if (pushTimer) clearTimeout(pushTimer); };
  }, [ready, a, profile, sessions, mastery, learning]);

  return null;
}

/** "Sync now" from the account screen. */
export function useSyncNow() {
  const { profile, sessions, mastery, learning, replaceData } = useStore();
  return async () => {
    const m = await syncOnce({ profile, sessions, mastery, learning });
    if (m) {
      lastPushed = JSON.stringify(forUpload(m));
      replaceData(m);
    }
    return !!m;
  };
}
