// Key-value storage for optional accounts: Upstash Redis over its REST API (free tier, added from
// the Vercel Marketplace, which sets KV_REST_API_URL and KV_REST_API_TOKEN). When running locally
// without it, a JSON file in the temp folder stands in, so the whole flow can be tested.
// In production without a store configured, accounts are reported as unavailable.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { env } from './util.js';

const url = () => env('KV_REST_API_URL') || env('UPSTASH_REDIS_REST_URL');
const token = () => env('KV_REST_API_TOKEN') || env('UPSTASH_REDIS_REST_TOKEN');
const onVercel = () => !!process.env.VERCEL;
const LOCAL = path.join(os.tmpdir(), 'lango-dev-kv.json');

export function kvReady() {
  return Boolean((url() && token()) || !onVercel());
}

async function redis(cmd) {
  const r = await fetch(url(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
    // A store that does not answer must not hold a function until its time limit.
    signal: AbortSignal.timeout(10000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`kv ${r.status} ${j.error || ''}`);
  return j.result;
}

function localRead() {
  try { return JSON.parse(fs.readFileSync(LOCAL, 'utf8')); } catch { return {}; }
}

export async function kvGet(key) {
  if (url() && token()) {
    const v = await redis(['GET', key]);
    return v == null ? null : JSON.parse(v);
  }
  if (onVercel()) throw new Error('kv not configured');
  const all = localRead();
  return key in all ? all[key] : null;
}

export async function kvDel(key) {
  if (url() && token()) return redis(['DEL', key]);
  if (onVercel()) throw new Error('kv not configured');
  const all = localRead();
  delete all[key];
  fs.writeFileSync(LOCAL, JSON.stringify(all));
  return 1;
}

/** Sets a value. `onlyNew` refuses to overwrite (used so two sign-ups cannot claim one email). */
export async function kvSet(key, value, { onlyNew = false } = {}) {
  if (url() && token()) {
    const r = await redis(onlyNew ? ['SET', key, JSON.stringify(value), 'NX'] : ['SET', key, JSON.stringify(value)]);
    return r === 'OK';
  }
  if (onVercel()) throw new Error('kv not configured');
  const all = localRead();
  if (onlyNew && key in all) return false;
  all[key] = value;
  fs.writeFileSync(LOCAL, JSON.stringify(all));
  return true;
}

// Counters for rate limits. In memory when there is no store (local runs and tests); with Upstash, one
// counter per key that expires by itself at the end of its window.
const counters = new Map();

/** Adds one to a counter that lasts `windowSec` seconds and returns the new count. */
export async function kvHit(key, windowSec) {
  if (url() && token()) {
    const r = await fetch(`${url()}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([['SET', key, '0', 'EX', String(windowSec), 'NX'], ['INCR', key]]),
      // A slow counter must not slow every request: after 800 ms the request goes through uncounted.
      signal: AbortSignal.timeout(800),
    });
    const j = await r.json().catch(() => null);
    const n = Array.isArray(j) ? Number(j[1]?.result) : NaN;
    if (!r.ok || !Number.isFinite(n)) throw new Error(`kv ${r.status}`);
    return n;
  }
  const now = Date.now();
  const c = counters.get(key);
  if (!c || c.until <= now) {
    if (counters.size > 5000) for (const [k, v] of counters) if (v.until <= now) counters.delete(k);
    counters.set(key, { n: 1, until: now + windowSec * 1000 });
    return 1;
  }
  c.n++;
  return c.n;
}

/** A set of strings (used to list registered push devices). Redis SADD / SREM / SMEMBERS, or the local file. */
export async function kvSetAdd(key, member) {
  if (url() && token()) return redis(['SADD', key, member]);
  if (onVercel()) throw new Error('kv not configured');
  const all = localRead();
  const list = new Set(Array.isArray(all[key]) ? all[key] : []);
  list.add(member);
  all[key] = [...list];
  fs.writeFileSync(LOCAL, JSON.stringify(all));
  return 1;
}

export async function kvSetRemove(key, member) {
  if (url() && token()) return redis(['SREM', key, member]);
  if (onVercel()) throw new Error('kv not configured');
  const all = localRead();
  all[key] = (Array.isArray(all[key]) ? all[key] : []).filter((m) => m !== member);
  fs.writeFileSync(LOCAL, JSON.stringify(all));
  return 1;
}

export async function kvSetMembers(key) {
  if (url() && token()) return (await redis(['SMEMBERS', key])) || [];
  if (onVercel()) throw new Error('kv not configured');
  const all = localRead();
  return Array.isArray(all[key]) ? all[key] : [];
}
