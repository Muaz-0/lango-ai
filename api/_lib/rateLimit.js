// Per-IP limits, so one address cannot run up the AI bills or crowd out everyone else. Limits are
// generous because many phones on one mobile network can share an address. The address itself is
// never stored: only a short hash of it, in a counter that expires with its window.
import { createHash } from 'node:crypto';
import { kvHit } from './kv.js';
import { send } from './util.js';

const WINDOW_SEC = 600;
/** Requests per IP in ten minutes, by route. */
export const LIMITS = {
  analyze: 60,
  transcribe: 80,
  // Enrolling a voice and its check: a handful of requests even with several tries.
  voice: 30,
  speak: 200,
  practice: 200,
  agent: 60,
  plan: 30,
  account: 30,
  // Notices from Stripe about subscriptions; they all come from Stripe's few addresses.
  billing: 300,
  feedback: 10,
  // "Someone new started Lango" notices to the team (see api/feedback.js).
  joined: 20,
  report: 10,
  push: 60,
};

export function clientIp(req) {
  const fwd = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req.headers?.['x-real-ip'] || '') || req.socket?.remoteAddress || 'unknown';
}

const hashIp = (ip) => createHash('sha256').update(`lango:${ip}`).digest('base64url').slice(0, 16);

/**
 * True when this request is over the limit; it has then been answered with 429. If the counter store
 * cannot be reached the request goes through: a broken counter must not take the app down.
 */
export async function overLimit(req, res, route) {
  const max = LIMITS[route];
  if (!max) return false;
  const slot = Math.floor(Date.now() / 1000 / WINDOW_SEC);
  let n;
  try {
    n = await kvHit(`rl:${route}:${hashIp(clientIp(req))}:${slot}`, WINDOW_SEC);
  } catch {
    return false;
  }
  if (n <= max) return false;
  const retry = (slot + 1) * WINDOW_SEC - Math.floor(Date.now() / 1000);
  res.setHeader('Retry-After', String(Math.max(1, retry)));
  send(res, 429, { error: 'Too many requests right now. Please wait a few minutes and try again.', code: 'rate_limited' });
  return true;
}
