// Lango Pro: a monthly subscription paid through Stripe Checkout. No Stripe library: a few REST calls.
// The card never touches Lango: the person pays on Stripe's own page and manages or cancels there too.
//
// What is stored per account: lango:sub:<id> = { customer, subscription, status, until, renews, updatedAt }
// and lango:cus:<customer> = <id>, so a notice from Stripe finds its account.
//
// Settings: STRIPE_SECRET_KEY turns payments on. The price is EXPO_PUBLIC_PRO_PRICE_USD (default 20), the
// same setting the app is built with. Stripe's page always shows the amount that is really charged.
import { env, fetchWithTimeout } from './util.js';
import { kvGet, kvSet, kvDel } from './kv.js';

const STRIPE = 'https://api.stripe.com/v1';
const key = () => env('STRIPE_SECRET_KEY');
export const billingReady = () => Boolean(key());

export function priceCents() {
  const n = Number(process.env.EXPO_PUBLIC_PRO_PRICE_USD);
  const usd = Number.isFinite(n) && n > 0 && n <= 500 ? n : 20;
  return Math.round(usd * 100);
}

const subKey = (id) => `lango:sub:${id}`;
const cusKey = (customer) => `lango:cus:${customer}`;
const openKey = (id) => `lango:co:${id}`;
const OK_ID = /^[A-Za-z0-9_]{6,120}$/;

/** Stripe takes form fields; nested values are written as a[b][0][c]=v. */
export function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v == null) continue;
    const name = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, name, out);
    else out.append(name, String(v));
  }
  return out;
}

export class BillingError extends Error {
  constructor(message, status = 502, code = 'billing') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function stripe(path, method = 'GET', params) {
  let r;
  try {
    r = await fetchWithTimeout(`${STRIPE}${path}`, {
      method,
      headers: { Authorization: `Bearer ${key()}`, ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : null) },
      body: params ? form(params).toString() : undefined,
    }, 15000);
  } catch {
    throw new BillingError('Could not reach the payment service. Please try again.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    // Stripe's own words can name the account's setup; the log gets the kind of error only.
    console.error('stripe', method, path.split('/')[1], r.status, j?.error?.type || '', j?.error?.code || '');
    const e = new BillingError('The payment service could not do that. Please try again.');
    e.stripeStatus = r.status;
    throw e;
  }
  return j;
}

const ACTIVE = new Set(['active', 'trialing', 'past_due']);

/** What the app needs to know, from the stored record. */
export function planOf(sub, now = Date.now()) {
  if (!sub || !sub.subscription) return null;
  const pro = ACTIVE.has(sub.status) && (!sub.until || sub.until > now - 86400000);
  return { pro, until: sub.until || undefined, renews: pro ? sub.renews !== false : false, status: sub.status };
}

/** A Stripe subscription as the record Lango keeps. The period end moved to the items in newer API versions. */
export function recordOf(s) {
  const end = s.current_period_end ?? s.items?.data?.[0]?.current_period_end ?? null;
  const cancels = s.cancel_at_period_end === true || s.cancel_at != null;
  return {
    customer: typeof s.customer === 'string' ? s.customer : s.customer?.id || '',
    subscription: s.id,
    status: s.status,
    until: end ? end * 1000 : 0,
    renews: !cancels && s.status !== 'canceled',
    updatedAt: Date.now(),
  };
}

async function saveFrom(id, s) {
  const rec = recordOf(s);
  await kvSet(subKey(id), rec);
  if (ACTIVE.has(rec.status)) await kvDel(openKey(id)).catch(() => {});
  if (rec.customer) await kvSet(cusKey(rec.customer), id);
  return rec;
}

/** Reads the subscription again from Stripe and stores it. */
async function refresh(id, subscriptionId) {
  return saveFrom(id, await stripe(`/subscriptions/${subscriptionId}`));
}

/**
 * The account's plan. The stored copy is used as long as its paid time has not run out; after that
 * Stripe is asked once (the month renewed, or it ended). If Stripe cannot be reached the stored copy stands.
 */
export async function readPlan(id) {
  const sub = await kvGet(subKey(id));
  if (!sub) return null;
  const now = Date.now();
  const stale = ACTIVE.has(sub.status) && sub.until && sub.until < now;
  // After a failed try, wait ten minutes: a sync must not hang on Stripe every time the app opens.
  if (stale && billingReady() && !(sub.triedAt && now - sub.triedAt < 600000)) {
    try {
      return planOf(await refresh(id, sub.subscription));
    } catch (e) {
      // Stripe no longer has it: it is over. Anything else: keep the copy and note the try.
      const next = e.stripeStatus === 404 ? { ...sub, status: 'canceled', renews: false, updatedAt: now } : { ...sub, triedAt: now };
      await kvSet(subKey(id), next).catch(() => {});
      return planOf(next);
    }
  }
  return planOf(sub);
}

const LOCALES = { en: 'en', ar: 'auto', fr: 'fr', es: 'es', de: 'de' };

/** Opens Stripe's payment page for this account. Answers with its address. */
export async function startCheckout({ id, email, origin, lang }) {
  const sub = await kvGet(subKey(id));
  if (planOf(sub)?.pro) throw new BillingError('You already have Lango Pro.', 409, 'already_pro');
  // A known customer: ask Stripe itself, in case a payment was made that is not stored here yet.
  if (sub?.customer) {
    const list = await stripe(`/subscriptions?customer=${encodeURIComponent(sub.customer)}&status=active&limit=1`);
    const live = list?.data?.[0];
    if (live) { await saveFrom(id, live); throw new BillingError('You already have Lango Pro.', 409, 'already_pro'); }
  }
  // A second tap, or a second device, within half an hour gets the same payment page, which can be paid once.
  const open = await kvGet(openKey(id));
  if (open?.url && open.cents === priceCents() && Date.now() - open.at < 30 * 60000) return { url: open.url };
  const s = await stripe('/checkout/sessions', 'POST', {
    mode: 'subscription',
    client_reference_id: id,
    ...(sub?.customer ? { customer: sub.customer } : email ? { customer_email: email } : null),
    line_items: [{
      quantity: 1,
      price_data: { currency: 'usd', unit_amount: priceCents(), recurring: { interval: 'month' }, product_data: { name: 'Lango Pro' } },
    }],
    subscription_data: { metadata: { uid: id } },
    locale: LOCALES[lang] || 'auto',
    success_url: `${origin}/pro?paid={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/pro?paid=no`,
  });
  if (!s.url) throw new BillingError('The payment service could not do that. Please try again.');
  await kvSet(openKey(id), { url: s.url, at: Date.now(), cents: priceCents() }).catch(() => {});
  return { url: s.url };
}

/** After the person comes back from the payment page: checks with Stripe that this payment is theirs. */
export async function confirmCheckout(id, sessionId) {
  if (!OK_ID.test(String(sessionId || ''))) throw new BillingError('That payment could not be found.', 400, 'bad_session');
  const s = await stripe(`/checkout/sessions/${sessionId}`);
  if (s.client_reference_id !== id) throw new BillingError('That payment could not be found.', 404, 'bad_session');
  if (s.status !== 'complete' || !s.subscription) return null;
  const subId = typeof s.subscription === 'string' ? s.subscription : s.subscription.id;
  return planOf(await refresh(id, subId));
}

/** Stripe's own page to change the card, see invoices or cancel. */
export async function openPortal(id, origin) {
  const sub = await kvGet(subKey(id));
  if (!sub?.customer) throw new BillingError('There is no subscription on this account.', 404, 'no_subscription');
  const p = await stripe('/billing_portal/sessions', 'POST', { customer: sub.customer, return_url: `${origin}/pro` });
  return { url: p.url };
}

/**
 * Before an account is deleted: stop the subscription now, so nobody keeps paying for an account that is
 * gone. Throws when Stripe cannot be reached, and the account is then not deleted.
 */
export async function endSubscription(id) {
  const sub = await kvGet(subKey(id));
  await kvDel(openKey(id)).catch(() => {});
  if (!sub) return;
  if (ACTIVE.has(sub.status) && sub.subscription) {
    if (!billingReady()) throw new BillingError('Could not cancel your subscription, so the account was not deleted. Please try again.');
    try {
      await stripe(`/subscriptions/${sub.subscription}`, 'DELETE');
    } catch (e) {
      // Already gone at Stripe is fine.
      if (e.stripeStatus !== 404) throw new BillingError('Could not cancel your subscription, so the account was not deleted. Please try again.');
    }
  }
  if (sub.customer) await kvDel(cusKey(sub.customer));
  await kvDel(subKey(id));
  await kvDel(openKey(id)).catch(() => {});
}

/**
 * A notice from Stripe (a renewal, a failed card, a cancellation). What the notice says is not trusted:
 * only its id is used, the event is read again from Stripe with Lango's own key, and then the subscription
 * itself. So a made-up notice changes nothing.
 */
export async function handleNotice(body) {
  const eventId = String(body?.id || '');
  if (!/^evt_[A-Za-z0-9_]{6,120}$/.test(eventId)) return { ok: false, status: 400 };
  let ev;
  try { ev = await stripe(`/events/${eventId}`); } catch (e) { return { ok: false, status: e.stripeStatus === 404 ? 400 : 502 }; }
  const o = ev?.data?.object || {};
  let subId = '';
  let uid = '';
  if (ev.type === 'checkout.session.completed') {
    subId = typeof o.subscription === 'string' ? o.subscription : o.subscription?.id || '';
    uid = o.client_reference_id || '';
  } else if (String(ev.type || '').startsWith('customer.subscription.')) {
    subId = o.id || '';
    uid = o.metadata?.uid || '';
  } else {
    return { ok: true, ignored: true };
  }
  if (!subId) return { ok: true, ignored: true };
  const s = await stripe(`/subscriptions/${subId}`).catch((e) => { if (e.stripeStatus === 404) return null; throw e; });
  if (!s) return { ok: true, ignored: true };
  uid = uid || s.metadata?.uid || (await kvGet(cusKey(typeof s.customer === 'string' ? s.customer : s.customer?.id || 'x'))) || '';
  if (!uid || !/^[A-Za-z0-9-]{8,64}$/.test(uid)) return { ok: true, ignored: true };
  // An older subscription's ending must not overwrite a newer one on the same account.
  const have = await kvGet(subKey(uid));
  if (have && have.subscription && have.subscription !== s.id && ACTIVE.has(have.status) && !ACTIVE.has(s.status)) return { ok: true, ignored: true };
  await saveFrom(uid, s);
  return { ok: true };
}
