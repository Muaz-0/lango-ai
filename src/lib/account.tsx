// Optional account: once signed in, practice history follows the learner to other devices.
// Without an account everything keeps working on this device, exactly as before.
import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FriendlyError, apiPost } from './api';
import { useStore } from './store';
import { forUpload, mergeData, type SyncData } from './syncMerge';

const KEY = 'lango:account';
export type Account = { email: string; token: string; syncedAt?: number };

let account: Account | null = null;
let loaded = false;
let syncing = false;
let lastError = '';
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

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
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    load();
    return () => { listeners.delete(l); };
  }, []);
  return { account, loaded, syncing, error: lastError };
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
}

/** Deletes the account and everything stored with it. This device keeps its own copy. */
export async function deleteAccount() {
  if (!account) return;
  await apiPost('/api/account', { action: 'delete', token: account.token }, 20000);
  await save(null);
}

/** Pulls the account's data, merges it with this device's, and returns the result to store. */
async function syncOnce(local: SyncData): Promise<SyncData | null> {
  const a = account;
  if (!a || syncing) return null;
  syncing = true;
  lastError = '';
  notify();
  try {
    const pulled = await apiPost<{ data: SyncData | null }>('/api/account', { action: 'pull', token: a.token }, 30000);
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
  const { ready, profile, sessions, mastery, replaceData } = useStore();
  const { account: a } = useAccount();
  const merged = useRef<string | null>(null);
  const data = { profile, sessions, mastery };
  const dataRef = useRef(data);
  useEffect(() => { dataRef.current = data; });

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
    }, 4000);
    return () => { if (pushTimer) clearTimeout(pushTimer); };
  }, [ready, a, profile, sessions, mastery]);

  return null;
}

/** "Sync now" from the account screen. */
export function useSyncNow() {
  const { profile, sessions, mastery, replaceData } = useStore();
  return async () => {
    const m = await syncOnce({ profile, sessions, mastery });
    if (m) {
      lastPushed = JSON.stringify(forUpload(m));
      replaceData(m);
    }
    return !!m;
  };
}
