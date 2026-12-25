// Lango Pro: who may do what (src/lib/plan.ts), and the server side with Stripe replaced by a stub
// (mocked: no real payment service is called).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FREE_RECORDINGS_PER_DAY, GRACE_MS, PRICE_USD, TRIAL_DAYS, allowed, levelOf, priceLabel, recordingsToday, trialDaysLeft } from '../src/lib/plan.ts';

const DAY = 86400000;
const NOW = new Date(2026, 11, 25, 15, 0, 0).getTime();

test('the offer: 20 dollars a month, 7 free days, 3 recordings a day when free', () => {
  assert.equal(PRICE_USD, 20);
  assert.equal(TRIAL_DAYS, 7);
  assert.equal(FREE_RECORDINGS_PER_DAY, 3);
  assert.equal(priceLabel(20), '$20');
  assert.equal(priceLabel(19.99), '$19.99');
});

test('the free days count from the first day and then end', () => {
  assert.equal(levelOf({ firstSeen: NOW }, NOW), 'trial');
  assert.equal(levelOf({ firstSeen: NOW - 6.9 * DAY }, NOW), 'trial');
  assert.equal(levelOf({ firstSeen: NOW - 7 * DAY }, NOW), 'free');
  assert.equal(levelOf({}, NOW), 'free');
  assert.equal(levelOf(null, NOW), 'free');
  assert.equal(trialDaysLeft({ firstSeen: NOW }, NOW), 7);
  assert.equal(trialDaysLeft({ firstSeen: NOW - 6.5 * DAY }, NOW), 1);
  assert.equal(trialDaysLeft({ firstSeen: NOW - 8 * DAY }, NOW), 0);
});

test('a paid month is Pro, with three days of grace for a phone that was offline when it renewed', () => {
  const old = NOW - 100 * DAY;
  assert.equal(levelOf({ firstSeen: old, server: { pro: true, until: NOW + DAY } }, NOW), 'pro');
  assert.equal(levelOf({ firstSeen: old, server: { pro: true, until: NOW - DAY } }, NOW), 'pro');
  assert.equal(levelOf({ firstSeen: old, server: { pro: true, until: NOW - GRACE_MS - 1 } }, NOW), 'free');
  assert.equal(levelOf({ firstSeen: old, server: { pro: false, until: NOW + DAY } }, NOW), 'free');
  assert.equal(levelOf({ firstSeen: old, server: null }, NOW), 'free');
});

test('free: three recordings a day, no call, no Live Coach; the free days and Pro open everything', () => {
  assert.equal(allowed('record', 'free', 0), true);
  assert.equal(allowed('record', 'free', 2), true);
  assert.equal(allowed('record', 'free', 3), false);
  assert.equal(allowed('call', 'free'), false);
  assert.equal(allowed('live', 'free'), false);
  for (const level of ['trial', 'pro'] as const) {
    assert.equal(allowed('record', level, 99), true);
    assert.equal(allowed('call', level), true);
    assert.equal(allowed('live', level), true);
  }
});

test("only today's takes with the Record button are counted", () => {
  const today = new Date(2026, 11, 25, 0, 0, 1).getTime();
  const sessions = [
    { createdAt: NOW - 1000, source: 'voice' as const },
    { createdAt: NOW - 2000, source: 'voice' as const, live: true }, // heard by the Live Coach
    { createdAt: NOW - 3000, source: 'text' as const },
    { createdAt: NOW - 4000, source: 'talk' as const },
    { createdAt: today, source: 'voice' as const },
    { createdAt: today - 2000, source: 'voice' as const }, // yesterday
    { createdAt: today - DAY, source: 'voice' as const },
  ];
  assert.equal(recordingsToday(sessions, NOW), 2);
  assert.equal(recordingsToday([], NOW), 0);
});

/* The server, with Stripe and the store stubbed. */
type Res = { statusCode: number; headers: Record<string, string>; body: string; setHeader(k: string, v: string): void; end(b: string): void };
const res = (): Res => ({ statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b; } });
const req = (body: unknown, headers: Record<string, string> = {}) => ({ method: 'POST', headers: { host: 'lango-ai-alpha.vercel.app', ...headers }, body });

type Call = { method: string; path: string; body: URLSearchParams | null };
function stubStripe(answers: Record<string, (c: Call) => unknown>) {
  const calls: Call[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: { method?: string; body?: string; headers?: Record<string, string> }) => {
    const u = String(url);
    if (!u.startsWith('https://api.stripe.com/v1')) return real(url as never, init as never);
    const c: Call = { method: init?.method || 'GET', path: u.replace('https://api.stripe.com/v1', ''), body: init?.body ? new URLSearchParams(init.body) : null };
    calls.push(c);
    assert.equal(init?.headers?.Authorization, 'Bearer sk_test_stub');
    const hit = Object.keys(answers).find((k) => `${c.method} ${c.path}`.startsWith(k));
    if (!hit) return new Response('{"error":{"type":"invalid_request_error"}}', { status: 404 });
    return new Response(JSON.stringify(answers[hit](c)), { status: 200 });
  }) as never;
  return { calls, restore: () => { globalThis.fetch = real; } };
}

const quiet = async <T>(f: () => Promise<T>) => {
  const [l, e] = [console.log, console.error];
  console.log = () => {}; console.error = () => {};
  try { return await f(); } finally { console.log = l; console.error = e; }
};

async function account() {
  const { default: handler } = await import('../api/account.js');
  const call = async (body: unknown, headers?: Record<string, string>) => {
    const r = res();
    await quiet(() => handler(req(body, headers), r));
    return { status: r.statusCode, json: JSON.parse(r.body || '{}') };
  };
  const email = `pro-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const up = await call({ action: 'signup', email, password: 'correct horse battery' });
  assert.equal(up.status, 200);
  const id = JSON.parse(Buffer.from(String(up.json.token).split('.')[0], 'base64url').toString()).id as string;
  return { call, token: up.json.token as string, email, id };
}

const stripeSub = (id: string, over: Record<string, unknown> = {}) => ({ id: 'sub_test12345', status: 'active', customer: 'cus_test12345', cancel_at_period_end: false, cancel_at: null, metadata: { uid: id }, items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 }] }, ...over });

test('without a Stripe key nothing can be bought, and syncing still works', async () => {
  delete process.env.STRIPE_SECRET_KEY;
  const a = await account();
  const c = await a.call({ action: 'checkout', token: a.token });
  assert.equal(c.status, 503);
  assert.equal(c.json.code, 'no_billing');
  const pull = await a.call({ action: 'pull', token: a.token });
  assert.equal(pull.status, 200);
  assert.equal(pull.json.plan, null);
});

test('subscribe, confirm, manage, and a cancellation notice from Stripe', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_stub';
  const a = await account();
  let sub = stripeSub(a.id);
  const s = stubStripe({
    'POST /checkout/sessions': () => ({ id: 'cs_test_abc123', url: 'https://checkout.stripe.com/c/pay/cs_test_abc123' }),
    'GET /checkout/sessions/cs_test_abc123': () => ({ id: 'cs_test_abc123', status: 'complete', client_reference_id: a.id, subscription: 'sub_test12345', customer: 'cus_test12345' }),
    'GET /checkout/sessions/cs_test_other1': () => ({ id: 'cs_test_other1', status: 'complete', client_reference_id: 'someone-else', subscription: 'sub_x' }),
    'GET /subscriptions/sub_test12345': () => sub,
    'POST /billing_portal/sessions': () => ({ url: 'https://billing.stripe.com/p/session/test' }),
    'GET /events/evt_real123456': () => ({ id: 'evt_real123456', type: 'customer.subscription.updated', data: { object: { id: 'sub_test12345', metadata: {} } } }),
    'DELETE /subscriptions/sub_test12345': () => ({ id: 'sub_test12345', status: 'canceled' }),
  });
  try {
    // Checkout: the price, the account and the way back are what Lango set.
    const c = await a.call({ action: 'checkout', token: a.token, email: a.email, lang: 'fr' }, { origin: 'https://lango-ai-alpha.vercel.app' });
    assert.equal(c.status, 200);
    assert.match(c.json.url, /^https:\/\/checkout\.stripe\.com\//);
    const sent = s.calls[0].body!;
    assert.equal(sent.get('mode'), 'subscription');
    assert.equal(sent.get('line_items[0][price_data][unit_amount]'), '2000');
    assert.equal(sent.get('line_items[0][price_data][currency]'), 'usd');
    assert.equal(sent.get('line_items[0][price_data][recurring][interval]'), 'month');
    assert.equal(sent.get('client_reference_id'), a.id);
    assert.equal(sent.get('subscription_data[metadata][uid]'), a.id);
    assert.equal(sent.get('success_url'), 'https://lango-ai-alpha.vercel.app/pro?paid={CHECKOUT_SESSION_ID}');

    // A second tap gets the same payment page, not a second one.
    const twice = await a.call({ action: 'checkout', token: a.token, email: a.email }, { origin: 'https://lango-ai-alpha.vercel.app' });
    assert.equal(twice.json.url, c.json.url);
    assert.equal(s.calls.filter((x) => x.method === 'POST' && x.path === '/checkout/sessions').length, 1);

    // Someone else's payment cannot be claimed.
    const stolen = await a.call({ action: 'confirm', token: a.token, session: 'cs_test_other1' });
    assert.equal(stolen.status, 404);
    assert.equal((await a.call({ action: 'plan', token: a.token })).json.plan, null);

    const ok = await a.call({ action: 'confirm', token: a.token, session: 'cs_test_abc123' });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.plan.pro, true);
    assert.equal(ok.json.plan.renews, true);
    assert.ok(ok.json.plan.until > Date.now());

    // The plan rides along with the sync, and a second checkout is refused.
    assert.equal((await a.call({ action: 'pull', token: a.token })).json.plan.pro, true);
    assert.equal((await a.call({ action: 'checkout', token: a.token })).json.code, 'already_pro');
    assert.match((await a.call({ action: 'portal', token: a.token }, { origin: 'https://lango-ai-alpha.vercel.app' })).json.url, /billing\.stripe\.com/);

    // A made-up notice changes nothing: its event does not exist at Stripe.
    const fake = await a.call({ id: 'evt_fake999999', type: 'customer.subscription.deleted', data: { object: { id: 'sub_test12345', status: 'canceled' } } }, { 'stripe-signature': 't=1,v1=x' });
    assert.equal(fake.status, 400);
    assert.equal((await a.call({ action: 'plan', token: a.token })).json.plan.pro, true);

    // A real one: the person cancelled, Pro stays until the paid month ends and then does not renew.
    sub = stripeSub(a.id, { cancel_at_period_end: true });
    const real = await a.call({ id: 'evt_real123456' }, { 'stripe-signature': 't=1,v1=x' });
    assert.equal(real.status, 200);
    const after = (await a.call({ action: 'plan', token: a.token })).json.plan;
    assert.equal(after.pro, true);
    assert.equal(after.renews, false);

    // Deleting the account stops the subscription at Stripe first.
    const del = await a.call({ action: 'delete', token: a.token });
    assert.equal(del.status, 200);
    assert.ok(s.calls.some((x) => x.method === 'DELETE' && x.path === '/subscriptions/sub_test12345'));
  } finally { s.restore(); delete process.env.STRIPE_SECRET_KEY; }
});

test('an account is not deleted while its subscription could not be stopped', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_stub';
  const a = await account();
  const real = globalThis.fetch;
  const s = stubStripe({
    'GET /checkout/sessions/cs_test_abc123': () => ({ status: 'complete', client_reference_id: a.id, subscription: 'sub_test12345' }),
    'GET /subscriptions/sub_test12345': () => stripeSub(a.id),
  });
  try {
    assert.equal((await a.call({ action: 'confirm', token: a.token, session: 'cs_test_abc123' })).json.plan.pro, true);
    s.restore();
    globalThis.fetch = (async () => new Response('{"error":{"type":"api_error"}}', { status: 500 })) as never;
    const del = await a.call({ action: 'delete', token: a.token });
    assert.equal(del.status, 502);
    globalThis.fetch = real;
    assert.equal((await a.call({ action: 'pull', token: a.token })).status, 200, 'the account is still there');
  } finally { globalThis.fetch = real; delete process.env.STRIPE_SECRET_KEY; }
});
