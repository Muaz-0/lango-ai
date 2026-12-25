// Optional accounts: sign up or sign in with an email and password, then keep practice history in
// sync across devices. Lango works fully without an account. Recordings are never uploaded:
// only the saved results (profile, sessions, correction progress) are stored.
//
// POST { action: 'signup' | 'login', email, password }  -> { token, email }
// POST { action: 'pull', token }                         -> { data, updatedAt }
// POST { action: 'push', token, data }                   -> { ok, updatedAt }
// POST { action: 'delete', token }                       -> { ok } (removes the account and its data)
//
// Lango Pro (see _lib/billing.js; here because the hosting plan allows twelve functions and this is the twelfth):
// POST { action: 'checkout', token, email?, lang? }      -> { url }   Stripe's payment page
// POST { action: 'confirm', token, session }             -> { plan }  after coming back from that page
// POST { action: 'plan', token }                         -> { plan }
// POST { action: 'portal', token }                       -> { url }   Stripe's page to manage or cancel
// A POST with a Stripe-Signature header is a notice from Stripe about a subscription.
import crypto from 'node:crypto';
import { cors, env, originAllowed, readBody, sendBad, send } from './_lib/util.js';
import { kvDel, kvGet, kvReady, kvSet } from './_lib/kv.js';
import { overLimit } from './_lib/rateLimit.js';
import { BillingError, billingReady, confirmCheckout, endSubscription, handleNotice, openPortal, readPlan, startCheckout } from './_lib/billing.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_DATA = 900 * 1024;
const TOKEN_DAYS = 180;
const tries = new Map(); // ip or email -> timestamps, best effort per instance

function limited(key, max = 8) {
  const now = Date.now();
  const list = (tries.get(key) || []).filter((t) => now - t < 15 * 60 * 1000);
  list.push(now);
  tries.set(key, list);
  return list.length > max;
}

// Locally a fixed development secret is fine; on the server AUTH_SECRET must be set.
const secret = () => env('AUTH_SECRET') || (process.env.VERCEL ? '' : 'lango-local-dev-secret');

const hashPassword = (password, salt) => new Promise((resolve, reject) => {
  crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key.toString('hex'))));
});

const userKey = (email) => `lango:user:${crypto.createHash('sha256').update(email).digest('hex')}`;
const dataKey = (id) => `lango:data:${id}`;

function sign(id) {
  const exp = Date.now() + TOKEN_DAYS * 86400000;
  const body = Buffer.from(JSON.stringify({ id, exp })).toString('base64url');
  const mac = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function verify(token) {
  const [body, mac] = String(token || '').split('.');
  if (!body || !mac) return null;
  const want = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  if (want.length !== mac.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(mac))) return null;
  try {
    const { id, exp } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return typeof id === 'string' && exp > Date.now() ? id : null;
  } catch {
    return null;
  }
}

/** Where the person is sent back to after Stripe: the page that asked, which cors() has already checked. */
function siteOf(req) {
  const origin = String(req.headers.origin || '');
  if (origin) return origin;
  const host = String(req.headers.host || '');
  return host && originAllowed(`https://${host}`, host) ? `https://${host}` : 'https://lango-ai-alpha.vercel.app';
}

/** A notice from Stripe. Answered 200 once handled or not for us; 5xx makes Stripe send it again later. */
async function notice(req, res) {
  if (await overLimit(req, res, 'billing')) return;
  if (!billingReady() || !kvReady()) return send(res, 503, { error: 'Payments are not turned on yet.', code: 'no_billing' });
  const body = await readBody(req).catch(() => null);
  try {
    const r = await handleNotice(body);
    return send(res, r.ok ? 200 : r.status, { ok: r.ok });
  } catch (e) {
    console.error('billing notice failed', e?.code || e?.message);
    return send(res, 502, { ok: false });
  }
}

export default async function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  if (req.method === 'OPTIONS') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  if (req.headers['stripe-signature']) return notice(req, res);
  if (await overLimit(req, res, 'account')) return;
  if (!kvReady() || !secret()) return send(res, 503, { error: 'Accounts are not available yet. Lango keeps working on this device.', code: 'not_configured' });

  const bRaw = await readBody(req).catch((e) => e);
  if (sendBad(res, bRaw)) return;
  const b = (bRaw instanceof Error ? null : bRaw) || {};
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';

  try {
    if (b.action === 'signup' || b.action === 'login') {
      const email = String(b.email || '').trim().toLowerCase().slice(0, 120);
      const password = String(b.password || '');
      if (!EMAIL_RE.test(email)) return send(res, 400, { error: 'Please enter a valid email address.' });
      if (password.length < 8 || password.length > 200) return send(res, 400, { error: 'Use a password of at least 8 characters.' });
      if (limited(`ip:${ip}`, 20) || limited(`email:${email}`)) return send(res, 429, { error: 'Too many tries. Please wait a few minutes.' });

      if (b.action === 'signup') {
        const salt = crypto.randomBytes(16).toString('hex');
        const id = crypto.randomUUID();
        const user = { id, salt, hash: await hashPassword(password, salt), createdAt: Date.now() };
        const created = await kvSet(userKey(email), user, { onlyNew: true });
        if (!created) return send(res, 409, { error: 'An account with this email already exists. Sign in instead.' });
        // Lets the account be deleted later from just the sign-in token.
        await kvSet(`lango:uid:${id}`, userKey(email));
        return send(res, 200, { token: sign(id), email });
      }
      const user = await kvGet(userKey(email));
      // Same answer for an unknown email and a wrong password.
      const hash = user ? await hashPassword(password, user.salt) : await hashPassword(password, 'no-user');
      if (!user || !crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(user.hash))) return send(res, 401, { error: 'Email or password is not right.' });
      return send(res, 200, { token: sign(user.id), email });
    }

    const id = verify(b.token);
    if (!id) return send(res, 401, { error: 'Please sign in again.', code: 'signed_out' });

    if (b.action === 'pull') {
      const saved = await kvGet(dataKey(id));
      // The subscription rides along, so the app never asks for it on its own. A failure here must not stop the sync.
      const plan = await readPlan(id).catch(() => undefined);
      return send(res, 200, { data: saved?.data ?? null, updatedAt: saved?.updatedAt ?? 0, plan });
    }
    if (b.action === 'plan') return send(res, 200, { plan: await readPlan(id) });
    if (b.action === 'checkout' || b.action === 'confirm' || b.action === 'portal') {
      if (!billingReady()) return send(res, 503, { error: 'Payments are not turned on yet.', code: 'no_billing' });
      const origin = siteOf(req);
      if (b.action === 'confirm') return send(res, 200, { plan: await confirmCheckout(id, b.session) });
      if (b.action === 'portal') return send(res, 200, await openPortal(id, origin));
      const email = String(b.email || '').trim().toLowerCase().slice(0, 120);
      return send(res, 200, await startCheckout({ id, email: EMAIL_RE.test(email) ? email : '', origin, lang: String(b.lang || '').slice(0, 2) }));
    }
    if (b.action === 'push') {
      const data = b.data && typeof b.data === 'object' ? b.data : null;
      if (!data) return send(res, 400, { error: 'Nothing to save.' });
      const size = Buffer.byteLength(JSON.stringify(data));
      if (size > MAX_DATA) return send(res, 413, { error: 'Your history is too large to sync. Delete some old sessions and try again.' });
      const updatedAt = Date.now();
      await kvSet(dataKey(id), { data, updatedAt });
      return send(res, 200, { ok: true, updatedAt });
    }
    if (b.action === 'delete') {
      // A subscription is stopped first. If that fails the account stays, so nobody pays for a deleted account.
      await endSubscription(id);
      const uk = await kvGet(`lango:uid:${id}`);
      if (uk) await kvDel(uk);
      await kvDel(dataKey(id));
      await kvDel(`lango:uid:${id}`);
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { error: 'Unknown action' });
  } catch (e) {
    if (e instanceof BillingError) return send(res, e.status, { error: e.message, code: e.code });
    console.error('account failed', e?.message);
    return send(res, 502, { error: 'Could not reach your account right now. Please try again.' });
  }
}
