// The calendar connection, end to end on a web export built with EXPO_PUBLIC_GOOGLE_CLIENT_ID set.
// Google is MOCKED: its sign-in page and its Calendar API are answered by this script, so no real account,
// no real calendar and no AI are involved. What is checked is Lango's own behaviour: nothing is asked of
// Google before a tap, the key never reaches storage, only real meetings are kept, the reminder and the
// message after a meeting say only what the saved data supports.
// Usage: node scripts/e2e/calendar.cjs <web export dir> [screenshot dir]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const [ROOT, SHOTS] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/calendar.cjs <web export dir> [screenshot dir]'); process.exit(2); }
const PORT = 9300 + Math.floor(Math.random() * 300);
const BASE = `http://localhost:${PORT}`;
const srv = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'application/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream' });
  r.end(fs.readFileSync(p));
}).listen(PORT);

const MIN = 60000;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const KEY = 'mock-google-key-9f2';
const SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly';
let pass = 0, fail = 0;
const check = (name, ok, detail) => { ok ? pass++ : fail++; console.log(`${ok ? '  ok  ' : '  FAIL'} ${name}${ok || detail === undefined ? '' : '  ' + JSON.stringify(detail).slice(0, 300)}`); };

const iso = (t) => new Date(t).toISOString();
const ev = (id, summary, start, mins, extra = {}) => ({ id, summary, status: 'confirmed', start: { dateTime: iso(start) }, end: { dateTime: iso(start + mins * MIN) }, attendees: [{ self: true, responseStatus: 'accepted' }, { responseStatus: 'accepted' }], ...extra });
const session = (id, at, analysis) => ({ id, createdAt: at, context: 'professional', source: 'voice', live: true, durationSec: 80, transcript: 'Yesterday I finish the report and I send it to the client.', segments: [], words: [], wordCount: 62, target: 'en',
  analysis: { engine: 'ai', overall: 6.5, level: 'B1', scores: { grammar: 6, vocabulary: 6, fluency: 7, clarity: 7 }, summary: 'Clear update.', fillers: [], vocabulary: [], pronunciation: [], nextStep: '', improved: '', grammar: [], strengths: [], ...analysis } });
const profile = (lang) => ({ name: 'Sam', goal: 'professional', createdAt: Date.now() - 9 * 864e5, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', ratingAsked: Date.now(), native: lang, guideSeen: true });

(async () => {
  const b = await chromium.launch();
  const open = async ({ lang = 'en', sessions = [], calendar = null, width = 390 } = {}) => {
    const ctx = await b.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    const google = []; // every request that left for Google
    const mock = { items: [], state: 'echo', error: '', api: 200 };
    await p.addInitScript(([pr, ss, l, cal]) => {
      if (!localStorage.getItem('lango:v1')) localStorage.setItem('lango:v1', JSON.stringify({ profile: pr, sessions: ss, mastery: [], lang: l }));
      localStorage.setItem('lango:tourSeen', '1');
      if (cal && !sessionStorage.getItem('seeded')) { localStorage.setItem('lango:calendar', JSON.stringify(cal)); sessionStorage.setItem('seeded', '1'); }
    }, [profile(lang), sessions, lang, calendar]);
    await p.route(/\/api\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
    await p.route(/^https:\/\/accounts\.google\.com\//, (r) => {
      const u = new URL(r.request().url());
      google.push({ host: 'accounts', q: Object.fromEntries(u.searchParams) });
      const state = mock.state === 'echo' ? u.searchParams.get('state') : mock.state;
      const back = mock.error ? `error=${mock.error}&state=${state}` : `access_token=${KEY}&token_type=Bearer&expires_in=3599&scope=${encodeURIComponent(SCOPE)}&state=${state}`;
      r.fulfill({ status: 302, headers: { location: `${u.searchParams.get('redirect_uri')}#${back}` } });
    });
    await p.route(/^https:\/\/(www|oauth2)\.googleapis\.com\//, (r) => {
      const u = new URL(r.request().url());
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      google.push({ host: u.hostname, path: u.pathname, q: Object.fromEntries(u.searchParams), auth: r.request().headers().authorization || '' });
      if (u.hostname === 'oauth2.googleapis.com') return r.fulfill({ status: 200, headers: CORS, body: '{}' });
      r.fulfill({ status: mock.api, headers: CORS, contentType: 'application/json', body: JSON.stringify(mock.api === 200 ? { items: mock.items } : { error: { code: mock.api } }) });
    });
    const text = () => p.evaluate(() => document.body.innerText);
    const stored = () => p.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), location.href]));
    const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
    return { ctx, p, errs, google, mock, text, stored, shot };
  };
  const now = Date.now();

  console.log('1. Connecting (Google mocked)');
  {
    const t = await open();
    await t.p.goto(`${BASE}/home`);
    await t.p.getByText('Connect your calendar').waitFor({ timeout: 20000 });
    check('Home offers the calendar to someone who has not connected', true);
    await t.shot('1-home-offer');
    await t.p.getByText('Connect your calendar').click();
    await t.p.getByText('Connect Google Calendar').waitFor({ timeout: 10000 });
    check('opening Home and the calendar screen asks Google for nothing', t.google.length === 0, t.google);
    check('the screen says what is read and where it is kept', /title and the time/.test(await t.text()) && /On this device only/.test(await t.text()));
    await t.shot('2-connect');
    t.mock.items = [
      ev('standup', 'Daily stand-up', now + 8 * MIN, 15),
      ev('client', 'Client call: delivery dates', now + 3 * 60 * MIN, 45),
      ev('tomorrow', '1:1 with Lina', now + 26 * 60 * MIN, 30),
      ev('allday', 'Company holiday', now, 30, { start: { date: '2026-12-25' }, end: { date: '2026-12-26' } }),
      ev('declined', 'Optional training', now + 60 * MIN, 30, { attendees: [{ self: true, responseStatus: 'declined' }, {}] }),
      ev('alone', 'Gym', now + 90 * MIN, 30, { attendees: undefined }),
      ev('focus', 'Focus time', now + 100 * MIN, 30, { eventType: 'focusTime' }),
    ];
    await t.p.getByText('Connect Google Calendar').click();
    await t.p.getByText('Google Calendar is connected').waitFor({ timeout: 15000 });
    const auth = t.google.find((g) => g.host === 'accounts');
    check('the tap goes to Google asking to read events only', !!auth && auth.q.response_type === 'token' && auth.q.scope === SCOPE && auth.q.redirect_uri === `${BASE}/calendar` && /^[0-9a-f]{32}$/.test(auth.q.state || '') && !auth.q.prompt, auth && auth.q);
    const api = t.google.find((g) => g.host === 'www.googleapis.com');
    check('one request for the events, with the key, asking only for the fields used', t.google.filter((g) => g.host === 'www.googleapis.com').length === 1 && api.auth === `Bearer ${KEY}` && api.path === '/calendar/v3/calendars/primary/events' && api.q.singleEvents === 'true' && /^items\(id,summary,status,eventType,start,end/.test(api.q.fields) && !/description|email|location/.test(api.q.fields), api);
    const body = await t.text();
    check('the meetings are listed', /Daily stand-up/.test(body) && /Client call: delivery dates/.test(body) && /1:1 with Lina/.test(body));
    check('all-day, declined, solo and focus blocks are left out', !/Company holiday|Optional training|Gym|Focus time/.test(body), body.slice(0, 400));
    const st = await t.stored();
    check('the key is not in storage or in the address', !st.includes(KEY) && !/access_token/.test(st), st.slice(-200));
    const cal = JSON.parse(await t.p.evaluate(() => localStorage.getItem('lango:calendar')));
    check('only id, title and times are saved', cal.events.length === 3 && cal.events.every((e) => Object.keys(e).sort().join() === 'end,id,start,title'), cal.events[0]);
    await t.shot('3-connected');

    console.log('2. Before a meeting');
    await t.p.goto(`${BASE}/home`);
    await t.p.getByText(/Starts in \d+ minutes?/).waitFor({ timeout: 20000 });
    const home = await t.text();
    check('Home says the meeting starts soon, by name', /Starts in [78] minutes/.test(home) && /Daily stand-up/.test(home), home.slice(0, 500));
    check('one tap turns on the Live Coach, or rehearses first', /Turn on Live Coach/.test(home) && /Rehearse first/.test(home));
    check('reading the saved calendar on Home asks Google for nothing', t.google.length === 2, t.google.length);
    await t.shot('4-home-soon');
    await t.p.getByText('Rehearse first').click();
    await t.p.waitForURL(/\/talk\?.*scene=standup/, { timeout: 10000 }).catch(() => {});
    check('Rehearse first opens the stand-up rehearsal', /scene=standup/.test(t.p.url()), t.p.url());

    console.log('3. Update and disconnect');
    await t.p.goto(`${BASE}/calendar`);
    await t.p.getByText('Update', { exact: true }).waitFor({ timeout: 15000 });
    const before = t.google.length;
    await t.p.waitForTimeout(800);
    check('opening the calendar screen again reads nothing', t.google.length === before);
    t.mock.items = [ev('standup', 'Daily stand-up', now + 8 * MIN, 15), ev('new', 'Budget review', now + 5 * 60 * MIN, 30)];
    await t.p.getByText('Update', { exact: true }).click();
    await t.p.getByText('Budget review').waitFor({ timeout: 15000 });
    const quiet = t.google.slice(before).find((g) => g.host === 'accounts');
    check('after a reload the key is gone, so Update goes through Google quietly', !!quiet && quiet.q.prompt === 'none', quiet && quiet.q);
    check('a meeting added later appears after Update', /Budget review/.test(await t.text()) && !/Client call/.test(await t.text()));
    const mid = t.google.length;
    await t.p.getByText('Update', { exact: true }).click();
    await t.p.waitForTimeout(1200);
    check('with the key still in memory, Update is one request and no trip to Google', t.google.slice(mid).length === 1 && t.google[mid].host === 'www.googleapis.com', t.google.slice(mid));
    await t.p.getByText('Disconnect calendar').click();
    await t.p.getByText('Connect Google Calendar').waitFor({ timeout: 10000 });
    check('Disconnect removes the saved meetings and cancels the key at Google', (await t.p.evaluate(() => localStorage.getItem('lango:calendar'))) === null && t.google.some((g) => g.host === 'oauth2.googleapis.com' && g.path === '/revoke'));
    check('no page errors', t.errs.length === 0, t.errs);
    await t.ctx.close();
  }

  console.log('4. When Google says no');
  {
    const t = await open();
    await t.p.goto(`${BASE}/calendar`);
    await t.p.getByText('Connect Google Calendar').waitFor({ timeout: 20000 });
    t.mock.error = 'access_denied';
    await t.p.getByText('Connect Google Calendar').click();
    await t.p.getByText(/was not given access/).waitFor({ timeout: 15000 }).catch(() => {});
    check('refusing at Google connects nothing and says so', /was not given access/.test(await t.text()) && (await t.p.evaluate(() => localStorage.getItem('lango:calendar'))) === null);
    t.mock.error = ''; t.mock.state = 'someone-elses-state';
    await t.p.getByText('Connect Google Calendar').click();
    await t.p.getByText(/could not be checked/).waitFor({ timeout: 15000 }).catch(() => {});
    check('an answer that does not carry this page\'s own value is refused', /could not be checked/.test(await t.text()) && !t.google.some((g) => g.host === 'www.googleapis.com'), t.google.map((g) => g.host));
    t.mock.state = 'echo'; t.mock.api = 403;
    await t.p.getByText('Connect Google Calendar').click();
    await t.p.getByText(/Google refused the request/).waitFor({ timeout: 15000 }).catch(() => {});
    check('a refusal from the Calendar API is explained, nothing saved', /Google refused the request/.test(await t.text()) && (await t.p.evaluate(() => localStorage.getItem('lango:calendar'))) === null);
    await t.ctx.close();
  }

  console.log('5. After a meeting');
  {
    const heard = { id: 'heard', title: 'Client call: delivery dates', start: now - 50 * MIN, end: now - 20 * MIN };
    const s = session('s-meeting', now - 30 * MIN, { strengths: ['You explained the delay clearly and stayed calm.'], grammar: [{ quote: 'Yesterday I finish the report', fix: 'Yesterday I finished the report', issue: 'Past tense', explanation: 'Use the past for finished actions.', time: 1 }] });
    const cal = (events) => ({ v: 1, source: 'google', connectedAt: now - 864e5, fetchedAt: now - 30 * MIN, events });
    for (const lang of ['en', 'ar']) {
      const t = await open({ lang, sessions: [s], calendar: cal([heard]) });
      await t.p.goto(`${BASE}/home`);
      await t.p.getByText('Client call: delivery dates').waitFor({ timeout: 20000 });
      const body = await t.text();
      if (lang === 'en') {
        const well = body.indexOf('You explained the delay clearly'); const fix = body.indexOf('Yesterday I finished the report');
        check('the message leads with what was said well, then one correction', well > 0 && fix > well && /After your meeting/.test(body) && /One thing to fix/.test(body), body.slice(0, 600));
        check('showing it asked Google and the server for nothing', t.google.length === 0);
        await t.p.getByText('One thing to fix').click();
        await t.p.waitForURL(/\/session\/s-meeting/, { timeout: 10000 }).catch(() => {});
        check('the correction opens the session it came from', /\/session\/s-meeting/.test(t.p.url()), t.p.url());
        await t.p.goto(`${BASE}/home`);
        await t.p.getByText('Client call: delivery dates').waitFor({ timeout: 20000 });
        await t.shot('5-home-after');
        await t.p.getByLabel('Close').click();
        await t.p.waitForTimeout(400);
        await t.p.reload();
        await t.p.waitForTimeout(2500);
        check('closed once, it stays closed', !/After your meeting/.test(await t.text()));
        // The day the meeting started on (just after midnight that is yesterday).
        await t.p.goto(`${BASE}/daily?day=${heard.start}`);
        await t.p.getByText('Your meetings').waitFor({ timeout: 15000 }).catch(() => {});
        check('the daily report lists the meeting and what Lango heard', /Your meetings/.test(await t.text()) && /Lango heard 62 words/.test(await t.text()));
        await t.shot('6-daily');
      } else {
        check('Arabic: the same message, right to left, no sideways scroll', /بعد اجتماعك/.test(body) && (await t.p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1);
        await t.shot('5-home-after-ar');
      }
      check(`no page errors (${lang})`, t.errs.length === 0, t.errs);
      await t.ctx.close();
    }
    const t = await open({ sessions: [session('other-day', now - 3 * 864e5, { strengths: ['Good pace.'] })], calendar: cal([heard]) });
    await t.p.goto(`${BASE}/home`);
    await t.p.getByText('Client call: delivery dates').waitFor({ timeout: 20000 });
    const body = await t.text();
    check('a meeting Lango did not hear gets no praise and no correction, only the truth', /Lango was not listening in this meeting/.test(body) && !/Good pace|One thing to fix/.test(body.split('Client call')[1].slice(0, 300)), body.slice(0, 500));
    await t.shot('7-home-not-heard');
    await t.ctx.close();
  }

  console.log(`${pass} of ${pass + fail} checks passed${fail ? `, ${fail} FAILED` : ''}`);
  await b.close(); srv.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('crashed:', e.message.split('\n')[0]); srv.close(); process.exit(1); });
