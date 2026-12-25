// MOCKED browser test of Lango Pro on a phone-sized screen (390 x 844, touch). The server and Stripe are
// fixed fakes in this file: no payment service is called and no money moves. It proves the app's own
// behaviour: what is locked and when, that opening pages calls nothing, and the way to and back from the
// payment page. The build must be made with EXPO_PUBLIC_PAYWALL=on.
// Usage: node scripts/e2e/pro.cjs <web export dir>      (SHOTS=<dir> also saves screenshots)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const [ROOT] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/pro.cjs <web export dir>'); process.exit(2); }
const PORT = 9100 + Math.floor(Math.random() * 150);
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const srv = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  r.end(fs.readFileSync(p));
}).listen(PORT);
const URL0 = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS;
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(500); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };

let bad = 0, n = 0;
const check = (name, ok, detail) => { n++; if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 500)); };
const DAY = 864e5;
const tx = 'We was playing football in the park.';
const voice = (id, ago) => ({ id, createdAt: Date.now() - ago, context: 'casual', source: 'voice', durationSec: 9, transcript: tx, segments: [{ start: 0, end: 9, text: tx }], words: [], wordCount: 7, target: 'en',
  analysis: { engine: 'ai', overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 6, fluency: 7, clarity: 7 }, summary: 'Clear.', fillers: [], vocabulary: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Agreement', improved: 'We were playing football in the park.', alternatives: [], grammar: [{ quote: 'We was playing football', fix: 'We were playing football', issue: 'Agreement', explanation: 'Plural.', time: 0 }] } });
const user = (sessions, lang = 'en') => ({ profile: { name: 'Sam', goal: 'casual', createdAt: Date.now() - 30 * DAY, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', ratingAsked: Date.now(), voicePromptOff: 1, guideSeen: true, native: lang }, sessions, mastery: [], lang });

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  /** A phone with the given saved data. `server` is the fake account server for this phone. */
  async function phone({ data, pro, account, server = {}, lang = 'en', width = 390 }) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, permissions: ['microphone'] });
    const p = await ctx.newPage();
    const calls = [];
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(([d, pr, acc]) => {
      if (localStorage.getItem('lango:v1')) return; // keep what the app saved across a reload or the way back from the payment page
      localStorage.setItem('lango:v1', JSON.stringify(d));
      localStorage.setItem('lango:tourSeen', '1');
      if (pr) localStorage.setItem('lango:pro', JSON.stringify(pr));
      if (acc) localStorage.setItem('lango:account', JSON.stringify(acc));
    }, [data || user([], lang), pro || null, account || null]);
    await p.route(/\/api\//, async (r) => {
      const u = new URL(r.request().url()).pathname.replace('/api/', '');
      let body = {};
      try { body = r.request().postDataJSON() || {}; } catch {}
      calls.push(u + (body.action ? ':' + body.action : ''));
      const json = (o, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(o) });
      if (u === 'account') {
        const f = server[body.action];
        if (f) { const out = await f(body); return json(out.body ?? out, out.status || 200); }
        if (body.action === 'signup' || body.action === 'login') return json({ token: 'tok.test', email: body.email });
        if (body.action === 'pull') return json({ data: null, updatedAt: 0, plan: null });
        return json({ ok: true, updatedAt: Date.now() });
      }
      return json({ ok: true, transcription: true });
    });
    return { p, ctx, calls, errs };
  }
  const text = (p) => p.evaluate(() => document.body.innerText);
  const at = (p) => new URL(p.url()).pathname + new URL(p.url()).search;

  console.log('1. A new person: seven free days, nothing locked, nothing asked of the server');
  {
    const { p, ctx, calls, errs } = await phone({});
    await p.goto(`${URL0}/home`); await p.waitForTimeout(2500);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('lango:pro') || 'null'));
    check('the free days start on the first day', saved && Math.abs(saved.firstSeen - Date.now()) < 60000, saved);
    await p.goto(`${URL0}/pro`); await p.waitForTimeout(1500);
    const t = await text(p);
    check('the Pro page says 7 free days are left', /7 free days left/.test(t), t.slice(0, 300));
    check('it shows the price, $20 a month', /\$20/.test(t) && /a month/.test(t));
    check('signed out: it offers an account first', /Create an account to subscribe/.test(t));
    check('opening Home and the Pro page calls the server 0 times', calls.length === 0, calls);
    await shot(p, 'pro-free-days');
    await p.goto(`${URL0}/profile`); await p.waitForTimeout(1500);
    check('Profile has a Lango Pro row that says the free days are on', /Lango Pro/.test(await text(p)) && /Free days: everything is open/.test(await text(p)));
    await p.goto(`${URL0}/practice`); await p.waitForTimeout(1500);
    await p.getByLabel('Start recording').click(); await p.waitForTimeout(1200);
    check('recording starts during the free days', at(p).startsWith('/practice') && await p.getByLabel('Stop recording').count() > 0, at(p));
    check('no page errors', errs.length === 0, errs);
    await ctx.close();
  }

  const OVER = { firstSeen: Date.now() - 10 * DAY };
  console.log('2. The free plan after the free days');
  {
    const two = await phone({ data: user([voice('a', 1000), voice('b', 2000), voice('old', 2 * DAY)]), pro: OVER });
    await two.p.goto(`${URL0}/practice`); await two.p.waitForTimeout(1500);
    await two.p.getByLabel('Start recording').click(); await two.p.waitForTimeout(1200);
    check('2 recordings today: the third still starts', at(two.p).startsWith('/practice') && await two.p.getByLabel('Stop recording').count() > 0, at(two.p));
    await two.ctx.close();

    const { p, ctx, calls } = await phone({ data: user([voice('a', 1000), voice('b', 2000), voice('c', 3000)]), pro: OVER });
    await p.goto(`${URL0}/practice`); await p.waitForTimeout(1500);
    await p.getByLabel('Start recording').click(); await p.waitForTimeout(1500);
    let t = await text(p);
    check('3 recordings today: the tap opens the Pro page instead', at(p).startsWith('/pro'), at(p));
    check('and says why, and that tomorrow is free again', /You have made your 3 recordings for today/.test(t), t.slice(0, 400));
    check('the free days are said to be over', /Your 7 free days are over/.test(t));
    await shot(p, 'pro-limit-reached');
    await p.goto(`${URL0}/learn`); await p.waitForTimeout(1500);
    check('Practice (your own mistakes) still opens', at(p).startsWith('/learn'), at(p));
    await p.goto(`${URL0}/call?scene=interview`); await p.waitForTimeout(2000);
    await p.getByText('Start the call').first().click(); await p.waitForTimeout(1500);
    check('"Start the call" opens the Pro page', at(p).startsWith('/pro') && /Rehearsal calls are part of Lango Pro/.test(await text(p)), at(p));
    await p.goto(`${URL0}/home`); await p.waitForTimeout(2500);
    await p.getByLabel('Turn on Lango in your next meeting').click(); await p.waitForTimeout(1500);
    check('turning on the Live Coach opens the Pro page', at(p).startsWith('/pro') && /The Live Coach is part of Lango Pro/.test(await text(p)), at(p));
    check('the Live Coach was not turned on', !/Live Coach is listening/.test(await text(p)));
    check('none of this called the server', calls.length === 0, calls);
    await ctx.close();
  }

  console.log('3. Subscribing: account, payment page (faked), back, Pro is on');
  {
    let paid = false;
    const server = {
      // The opening sync is slow and was answered from before the payment was stored.
      pull: async () => { const was = paid; await new Promise((r) => setTimeout(r, was ? 2500 : 0)); return { data: null, updatedAt: 0, plan: null }; },
      checkout: async () => { paid = true; return { url: `${URL0}/pro?paid=cs_test_fake1` }; },
      confirm: async (b) => (b.session === 'cs_test_fake1' ? { plan: { pro: true, until: Date.now() + 30 * DAY, renews: true, status: 'active' } } : { status: 404, body: { error: 'That payment could not be found.' } }),
      portal: async () => ({ url: `${URL0}/pro?portal=1` }),
    };
    const { p, ctx, calls, errs } = await phone({ data: user([voice('a', 1000), voice('b', 2000), voice('c', 3000)]), pro: OVER, server });
    await p.goto(`${URL0}/pro`); await p.waitForTimeout(1500);
    await p.getByText('Create an account to subscribe').click(); await p.waitForTimeout(1500);
    check('the button leads to the account page', at(p).startsWith('/account'), at(p));
    await p.getByPlaceholder('you@example.com').fill('sam@example.com');
    await p.getByPlaceholder('At least 8 characters').fill('a long password');
    await p.getByRole('button', { name: 'Create account' }).click(); await p.waitForTimeout(2500);
    check('after signing up it comes back to the Pro page', at(p).startsWith('/pro'), at(p));
    check('which now offers "Subscribe for $20 a month"', /Subscribe for \$20 a month/.test(await text(p)));
    await shot(p, 'pro-subscribe');
    calls.length = 0;
    await p.getByText('Subscribe for $20 a month').click();
    await p.waitForURL(/paid=cs_test_fake1/, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(1800);
    let t = await text(p);
    check('back from the payment page: "Welcome to Lango Pro"', /Welcome to Lango Pro\. Everything is open\./.test(t), t.slice(0, 400));
    check('and the renewal date', /Lango Pro is on\. It renews on/.test(t));
    check('the payment marker left the address', !/paid=/.test(p.url()), p.url());
    await p.waitForTimeout(3000); // the slow sync answers now, with nothing about a subscription
    t = await text(p);
    check('the late sync answer does not take Pro away', /Lango Pro is on\. It renews on/.test(t) && /Welcome to Lango Pro/.test(t), t.slice(0, 300));
    check('the payment was confirmed once', calls.filter((c) => c === 'account:confirm').length === 1, calls);
    await shot(p, 'pro-welcome');
    check('"Manage or cancel" is offered instead of Subscribe', /Manage or cancel/.test(t) && !/Subscribe for/.test(t));
    await p.goto(`${URL0}/practice`); await p.waitForTimeout(1500);
    await p.getByLabel('Start recording').click(); await p.waitForTimeout(1200);
    check('with Pro a fourth recording today starts', at(p).startsWith('/practice') && await p.getByLabel('Stop recording').count() > 0, at(p));
    check('no page errors', errs.length === 0, errs);
    await ctx.close();
  }

  console.log('4. Coming back without paying, and a payment not confirmed yet');
  {
    const ACC = { email: 'sam@example.com', token: 'tok.test' };
    let tries = 0;
    const server = { confirm: async () => ({ plan: null }), plan: async () => ({ plan: ++tries >= 1 ? { pro: true, until: Date.now() + 30 * DAY, renews: true, status: 'active' } : null }) };
    const a = await phone({ pro: OVER, account: ACC, server });
    await a.p.goto(`${URL0}/pro?paid=no`); await a.p.waitForTimeout(2000);
    check('"No payment was made." and Subscribe is still there', /No payment was made\./.test(await text(a.p)) && /Subscribe for/.test(await text(a.p)), (await text(a.p)).slice(0, 300));
    await a.p.goto(`${URL0}/pro?paid=cs_test_slow1`); await a.p.waitForTimeout(2500);
    let t = await text(a.p);
    check('not confirmed yet: it says so and offers "Check again"', /still being confirmed/.test(t) && /Check again/.test(t), t.slice(0, 400));
    await a.p.getByRole('button', { name: 'Check again' }).click(); await a.p.waitForTimeout(1500);
    check('"Check again" turns Pro on once the payment is known', /Welcome to Lango Pro/.test(await text(a.p)));
    await a.ctx.close();
  }

  console.log('5. A subscriber who cancelled, and the page in Arabic on a small phone');
  {
    const ACC = { email: 'sam@example.com', token: 'tok.test' };
    const plan = { pro: true, until: Date.now() + 12 * DAY, renews: false, status: 'active' };
    const a = await phone({ pro: { firstSeen: Date.now() - 60 * DAY, server: plan }, account: ACC, server: { pull: async () => ({ data: null, updatedAt: 0, plan }) } });
    await a.p.goto(`${URL0}/pro`); await a.p.waitForTimeout(1800);
    check('cancelled: "on until ... It will not renew."', /It will not renew\./.test(await text(a.p)), (await text(a.p)).slice(0, 300));
    await shot(a.p, 'pro-cancelled');
    await a.ctx.close();
    const ar = await phone({ data: user([], 'ar'), pro: OVER, lang: 'ar', width: 320 });
    await ar.p.goto(`${URL0}/pro`); await ar.p.waitForTimeout(2500);
    const side = await ar.p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('Arabic at 320 px: no sideways scrolling, price shown', side <= 1 && /\$20/.test(await text(ar.p)), side);
    await shot(ar.p, 'pro-arabic-320');
    await ar.ctx.close();
  }

  console.log(`${n - bad} of ${n} checks passed${bad ? `, ${bad} FAILED` : ''}`);
  await browser.close(); srv.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('crashed:', e.message.split('\n')[0]); srv.close(); process.exit(1); });
