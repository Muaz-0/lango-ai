// Push notifications. Devices register their Expo push token and their choices; the server can send
// weekly reports and practice reminders through the Expo push service (free, no extra account).
//
// Delivery is OFF unless PUSH_NOTIFICATIONS_ENABLED=true is set on the server. While it is off,
// 'send' and 'run' only report what they would have sent (dryRun) and nothing reaches any device.
// Turning it on is a release step that needs the owner's approval (docs/NOTIFICATIONS.md).
//
// POST { action: 'register', token, platform, tzOffset, prefs, account? } -> { ok, delivery }
// POST { action: 'unregister', token }                                    -> { ok }
// POST { action: 'send', tokens, kind, title?, body?, data? }  (admin)    -> { ok, dryRun, count, removed }
// POST { action: 'run' }                                      (admin/cron)-> { ok, dryRun, due, removed }
// Admin calls need the header Authorization: Bearer <PUSH_ADMIN_SECRET>.
import crypto from 'node:crypto';
import { cors, env, fetchWithTimeout, readBody, send, sendBad, trace } from './_lib/util.js';
import { overLimit } from './_lib/rateLimit.js';
import { kvDel, kvGet, kvReady, kvSet, kvSetAdd, kvSetMembers, kvSetRemove } from './_lib/kv.js';
import { chunks, cleanPrefs, deadTokens, deliveryEnabled, dueWeekly, localTime, message, validToken } from './_lib/push.js';

const INDEX = 'lango:push:index';
const devKey = (id) => `lango:push:dev:${id}`;
const idOf = (token) => crypto.createHash('sha256').update(token).digest('hex').slice(0, 32);
const EXPO_URL = 'https://exp.host/--/api/v2/push/send';
const hits = new Map();

function limited(key, max = 20) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now);
  hits.set(key, list);
  // Forget addresses that have been quiet, so the map does not grow for the life of the instance.
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > 10 * 60 * 1000) hits.delete(k);
  return list.length > max;
}

function isAdmin(req) {
  const secret = env('PUSH_ADMIN_SECRET');
  const got = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
  if (!secret || !got || got.length !== secret.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(secret));
}

/** Sends through Expo, one retry after a short wait when Expo is busy. Dead tokens are removed. */
async function deliver(messages) {
  let removed = 0;
  const failed = [];
  for (const batch of chunks(messages, 100)) {
    let tickets = null;
    for (let attempt = 0; attempt < 2 && !tickets; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1500));
      try {
        const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
        if (env('EXPO_ACCESS_TOKEN')) headers.Authorization = `Bearer ${env('EXPO_ACCESS_TOKEN')}`;
        const r = await fetchWithTimeout(EXPO_URL, { method: 'POST', headers, body: JSON.stringify(batch) }, 20000);
        if (r.status === 429 || r.status >= 500) continue;
        const j = await r.json().catch(() => ({}));
        tickets = Array.isArray(j.data) ? j.data : [];
      } catch {}
    }
    if (!tickets) { failed.push(...batch.map((m) => m.to)); continue; }
    for (const t of deadTokens(batch, tickets)) {
      await kvDel(devKey(idOf(t))).catch(() => {});
      await kvSetRemove(INDEX, idOf(t)).catch(() => {});
      removed++;
    }
  }
  return { removed, failed: failed.length };
}

export default async function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(''); }
  const { info } = trace(req, res, 'push');
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  // The scheduler's own calls (signed with the admin secret) are never held back: a weekly report has one
  // 15 minute slot, and a 429 would skip that week.
  if (!isAdmin(req) && (await overLimit(req, res, 'push'))) return;
  if (!kvReady()) return send(res, 503, { error: 'Notifications are not available right now.' });
  const bodyRaw = await readBody(req).catch((e) => e);
  if (sendBad(res, bodyRaw)) return;
  const body = (bodyRaw instanceof Error ? null : bodyRaw) || {};
  const action = String(body.action || '');
  const enabled = deliveryEnabled(process.env.PUSH_NOTIFICATIONS_ENABLED);
  info.action = action;
  info.delivery = enabled;

  try {
    if (action === 'register') {
      const ip = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim() || 'local';
      if (limited(`reg:${ip}`)) return send(res, 429, { error: 'Too many requests. Please try again later.' });
      if (!validToken(body.token)) return send(res, 400, { error: 'Invalid push token.' });
      const id = idOf(body.token);
      const old = await kvGet(devKey(id));
      const rec = {
        token: body.token,
        platform: ['ios', 'android'].includes(body.platform) ? body.platform : 'unknown',
        tzOffset: Number.isFinite(body.tzOffset) ? body.tzOffset : 0,
        prefs: cleanPrefs(body.prefs),
        lastWeekly: old?.lastWeekly || null,
        updatedAt: Date.now(),
      };
      await kvSet(devKey(id), rec);
      await kvSetAdd(INDEX, id);
      return send(res, 200, { ok: true, delivery: enabled });
    }

    if (action === 'unregister') {
      if (!validToken(body.token)) return send(res, 400, { error: 'Invalid push token.' });
      const id = idOf(body.token);
      await kvDel(devKey(id));
      await kvSetRemove(INDEX, id);
      return send(res, 200, { ok: true });
    }

    if (action === 'send' || action === 'run') {
      if (!isAdmin(req)) return send(res, 401, { error: 'Not allowed.' });
      let messages = [];
      const now = Date.now();
      const due = [];
      if (action === 'send') {
        const tokens = (Array.isArray(body.tokens) ? body.tokens : []).filter(validToken).slice(0, 1000);
        const kind = String(body.kind || '');
        const extra = {};
        if (typeof body.title === 'string') extra.title = body.title.slice(0, 120);
        if (typeof body.body === 'string') extra.body = body.body.slice(0, 240);
        if (body.data && typeof body.data === 'object') extra.data = body.data;
        messages = tokens.map((t) => message(t, kind, extra));
      } else {
        // Read in parallel batches, so many devices fit in the function's time limit.
        for (const ids of chunks(await kvSetMembers(INDEX), 25)) {
          const recs = await Promise.all(ids.map((id) => kvGet(devKey(id)).catch(() => null)));
          recs.forEach((rec, i) => {
            if (rec && validToken(rec.token) && dueWeekly(rec, now)) { messages.push(message(rec.token, 'weekly')); due.push({ id: ids[i], rec }); }
          });
        }
      }
      info.count = messages.length;
      // Switched off: say what would have happened, send nothing.
      if (!enabled) return send(res, 200, { ok: true, dryRun: true, count: messages.length });
      const out = await deliver(messages);
      for (const batch of chunks(due, 25)) await Promise.all(batch.map(({ id, rec }) => kvSet(devKey(id), { ...rec, lastWeekly: localTime(now, rec.tzOffset).date }).catch(() => {})));
      return send(res, 200, { ok: true, dryRun: false, count: messages.length, ...out });
    }

    return send(res, 400, { error: 'Unknown action.' });
  } catch (e) {
    info.error = String(e?.message || e).slice(0, 80);
    return send(res, 500, { error: 'Something went wrong. Please try again.' });
  }
}
