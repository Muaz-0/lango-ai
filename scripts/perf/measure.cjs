// Repeatable phone-profile measurement of a Lango AI web export. The same steps run on every build so the
// numbers compare. Phone profile: 390 x 844, touch, CPU slowed 4x, about 6 Mbps network with 150 ms delay,
// 40 saved sessions. The server is mocked (300 ms per call), so these are the app's own costs, not the AI's.
// Usage: node scripts/perf/measure.cjs <web export dir> [runs=3] [speech.wav]
// Prints one JSON line of medians. Budgets live in docs/MOBILE_PERFORMANCE.md.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const [ROOT, RUNS = '3', VOICE] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/perf/measure.cjs <web export dir> [runs=3] [speech.wav]'); process.exit(2); }
const PORT = 8800 + Math.floor(Math.random() * 150);
const srv = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  const body = fs.readFileSync(p);
  const type = p.endsWith('.js') ? 'application/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream';
  if (/\.(js|html|json|css)$/.test(p)) { r.writeHead(200, { 'content-type': type, 'content-encoding': 'gzip' }); r.end(zlib.gzipSync(body)); } else { r.writeHead(200, { 'content-type': type, 'content-length': body.length }); r.end(body); }
}).listen(PORT);

const jsDir = path.join(ROOT, '_expo/static/js/web');
// The bundle is what index.html loads on start. Chunks loaded later (the French, Spanish and German text,
// fetched only for someone using that language) are counted apart, so neither number hides the other.
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const files = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'));
const onStart = files.filter((f) => html.includes(f));
const read = (list) => list.map((f) => fs.readFileSync(path.join(jsDir, f)));
const bundle = read(onStart.length ? onStart : files);
const later = read(onStart.length ? files.filter((f) => !onStart.includes(f)) : []);
const bundleBytes = bundle.reduce((a, b) => a + b.length, 0);
const bundleGzip = bundle.reduce((a, b) => a + zlib.gzipSync(b).length, 0);
const lazyChunksGzip = later.map((b) => zlib.gzipSync(b).length);

// A varied account, the way real history looks: a few habits come back often and many appear once or twice,
// so the Practice tab and the Learning records are measured on a full profile. SESSIONS=300 measures a long history.
const COUNT = +process.env.SESSIONS || 40;
const VERBS = [['go', 'went'], ['eat', 'ate'], ['see', 'saw'], ['take', 'took'], ['buy', 'bought'], ['meet', 'met'], ['leave', 'left'], ['find', 'found']];
const SUBJ = ['We', 'They', 'My friends', 'The kids', 'My parents'];
const NOUNS = ['market', 'office', 'school', 'park', 'station', 'airport', 'garden', 'library', 'museum', 'beach', 'river', 'hospital'];
const PREPS = [['in', 'on'], ['on', 'in'], ['at', 'in'], ['to', 'for'], ['for', 'to'], ['of', 'from'], ['with', 'by'], ['in', 'at'], ['about', 'of'], ['since', 'for']];
const ADJ = [['big', 'huge'], ['nice', 'pleasant'], ['good', 'excellent'], ['bad', 'terrible'], ['small', 'tiny'], ['happy', 'delighted'], ['sad', 'upset'], ['hard', 'tough'], ['old', 'ancient'], ['fast', 'rapid'], ['cold', 'freezing'], ['hot', 'boiling'], ['funny', 'hilarious'], ['boring', 'dull'], ['busy', 'hectic'], ['quiet', 'peaceful'], ['loud', 'noisy'], ['cheap', 'affordable'], ['dirty', 'filthy'], ['tired', 'exhausted']];
const pick = (list, i, step = 1) => list[(i * step) % list.length];
function sessionAt(i) {
  const [b, past] = pick(VERBS, i); const n = pick(NOUNS, i, 5); const sub = pick(SUBJ, i, 3); const [pa, pb] = pick(PREPS, i, 7); const [adj, better] = pick(ADJ, i, 11);
  const grammar = [
    { quote: `Yesterday I ${b} to the ${n}`, fix: `Yesterday I ${past} to the ${n}`, issue: 'Verb tense', explanation: 'Use the past for finished actions.', time: 1 },
    { quote: `${sub} was buying`, fix: `${sub} were buying`, issue: 'Agreement', explanation: 'Plural subject.', time: 4 },
    { quote: `we stayed ${pa} the ${n}`, fix: `we stayed ${pb} the ${n}`, issue: 'Preposition', explanation: 'This noun takes another preposition.', time: 7 },
    i % 3 === 0 ? { quote: 'I am agree', fix: 'I agree', issue: 'Extra verb', explanation: 'Agree is already a verb.', time: 9 } : { quote: `I walked to ${pick(NOUNS, i, 7)}`, fix: `I walked to the ${pick(NOUNS, i, 7)}`, issue: 'Article', explanation: 'A known place takes the.', time: 9 }];
  const parts = [...grammar.map((g) => g.quote + ' with my friend.'), `Um it was a very ${adj} day.`];
  const segments = parts.map((text, j) => ({ start: j * 3.5, end: j * 3.5 + 3.2, text }));
  return { id: 's' + i, createdAt: Date.now() - i * 864e5 / 2, context: 'casual', source: 'voice', durationSec: 40 + (i % 30), transcript: parts.join(' '), segments, wordCount: parts.join(' ').split(' ').length, target: 'en',
    analysis: { engine: 'ai', overall: 5 + (i % 4), level: 'B1', scores: { grammar: 5, vocabulary: 7, fluency: 6, clarity: 7 }, summary: 'A clear little story.', fillers: [{ word: 'um', count: 2 }], grammar,
      vocabulary: [{ quote: `very ${adj}`, better, explanation: 'More precise.' }], pronunciation: [], strengths: ['Clear story'], nextStep: 'Watch your past tenses.', improved: grammar.map((g) => g.fix + ' with my friend.').join(' '), alternatives: [] } };
}
const sessions = Array.from({ length: COUNT }, (_, i) => sessionAt(i));
// What the mocked server answers for the recording made during the run.
const FRESH = sessionAt(1);
const seed = JSON.stringify({ profile: { name: 'Sam', goal: 'casual', createdAt: Date.now() - 864e5 * 30, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', ratingAsked: Date.now(), voicePromptOff: 1 }, sessions, mastery: [], lang: 'en' });

async function once() {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(VOICE ? [`--use-file-for-fake-audio-capture=${VOICE}`] : []), '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['microphone'] });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  let api = [];
  await p.route(/\/api\//, (r) => {
    const u = new URL(r.request().url()).pathname.replace('/api/', ''); api.push(u);
    const body = u === 'transcribe' ? { text: FRESH.transcript, segments: FRESH.segments, language: 'en', detected: 'en', duration: 10.5 } : u === 'analyze' ? FRESH.analysis : { ok: true, transcription: true, why: 'Plural subject.', kind: 'grammar', lang: 'en' };
    setTimeout(() => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }), u === 'transcribe' || u === 'analyze' ? 300 : 0);
  });
  await p.addInitScript((s) => {
    if (!localStorage.getItem('lango:v1')) localStorage.setItem('lango:v1', s);
    localStorage.setItem('lango:tourSeen', '1');
    window.__lt = [];
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(e.duration))).observe({ type: 'longtask', buffered: true }); } catch { /* not supported */ }
  }, seed);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8 * 4, uploadThroughput: 750 * 1024 / 8 });
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const script = (a, z) => Math.round((z.ScriptDuration - a.ScriptDuration) * 1000);
  const longTasks = () => p.evaluate(() => { const l = window.__lt.splice(0); return { n: l.length, worst: Math.round(Math.max(0, ...l)) }; });
  const painted = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const shows = (s, ms = 60000) => p.waitForFunction((x) => document.body && document.body.innerText.includes(x), s, { timeout: ms, polling: 50 });
  // Heap is read after a forced collection, so the number is what is really held, not what is waiting to be freed.
  const heap = async () => { await p.evaluate(() => { if (window.gc) window.gc(); }); return +((await metrics()).JSHeapUsedSize / 1048576).toFixed(1); };
  const out = {};

  let t0 = Date.now();
  await p.goto(`http://localhost:${PORT}/home`, { waitUntil: 'commit' });
  await p.getByRole('tab').first().waitFor({ timeout: 60000 });
  out.loadMs = Date.now() - t0;
  let m0 = await metrics();
  out.loadScriptMs = Math.round(m0.ScriptDuration * 1000);
  await p.waitForTimeout(2500); await longTasks(); m0 = await metrics();
  await p.waitForTimeout(6000);
  out.idle6sScriptMs = script(m0, await metrics());
  out.heapMB = await heap();

  // Tab switching: every tab twice, time from tap to painted.
  // Icon fonts put a private-use glyph in a tab's text: leave it out of the name.
  const names = (await p.getByRole('tab').allInnerTexts()).map((x) => x.replace(/[\uE000-\uF8FF]/g, '').trim()).filter(Boolean);
  out.tabs = names.length;
  const times = [];
  for (let round = 0; round < 2; round++) for (const name of [...names, names[0]]) {
    t0 = Date.now();
    await p.getByRole('tab', { name, exact: true }).click();
    await p.waitForFunction((x) => { const el = [...document.querySelectorAll('[role=tab]')].find((e) => e.innerText.replace(/[\uE000-\uF8FF]/g, '').trim() === x); return el && el.getAttribute('aria-selected') === 'true'; }, name, { polling: 'raf' });
    await painted();
    times.push(Date.now() - t0);
  }
  out.tabSwitchMs = Math.round(times.reduce((a, x) => a + x, 0) / times.length);

  // The Practice tab (builds that have one): what opening it costs, and that it asks the server for nothing.
  const tabNamed = (x) => names.find((n) => n === x || n.endsWith(x));
  if (tabNamed('Practice')) {
    await p.getByRole('tab', { name: names[0], exact: true }).click(); await painted(); await p.waitForTimeout(500); await longTasks();
    api = []; m0 = await metrics(); t0 = Date.now();
    await p.getByRole('tab', { name: tabNamed('Practice'), exact: true }).click();
    await shows('Your top mistakes'); await painted();
    out.practiceOpenMs = Date.now() - t0;
    out.practiceOpenScriptMs = script(m0, await metrics());
    out.practiceOpenLongTasks = (await longTasks()).n;
    await p.waitForTimeout(1200);
    out.practiceOpenApiCalls = api.length;
    out.practiceOpenAudioLoaded = await p.evaluate(() => document.querySelectorAll('audio').length);
    // Other tabs (Profile, Home) also link to Learning records and stay mounted behind the Practice tab:
    // click the one that is on top (a trial click fails on links covered by the Practice tab).
    const links = await p.getByText('Learning records', { exact: true }).all();
    let onTop = null;
    for (const l of links) if (!onTop && await l.click({ trial: true, timeout: 800 }).then(() => true, () => false)) onTop = l;
    m0 = await metrics(); t0 = Date.now();
    await (onTop || links[links.length - 1]).click();
    await shows('Skills I need to practice'); await painted();
    out.recordsOpenMs = Date.now() - t0;
    out.recordsOpenScriptMs = script(m0, await metrics());
    out.recordsApiCalls = api.length;
  }

  // Recording for 10 s: the screen must stay cheap while the mic is on.
  await p.goto(`http://localhost:${PORT}/practice`);
  await p.getByLabel('Start recording').first().waitFor();
  await p.waitForTimeout(1500);
  await p.getByLabel('Start recording').first().click();
  await p.getByLabel('Stop recording').first().waitFor();
  m0 = await metrics(); await longTasks();
  await p.waitForTimeout(10000);
  out.recording10sScriptMs = script(m0, await metrics());
  out.recordingLongTasks = (await longTasks()).n;
  t0 = Date.now();
  await p.getByLabel('Stop recording').first().click();
  await shows('Your Analysis');
  out.stopToResultsMs = Date.now() - t0; // includes 2 x 300 ms of mocked server time
  await p.waitForTimeout(800);
  out.heapAfterMB = await heap();
  out.pageErrors = errs.length;
  await b.close();
  return out;
}

(async () => {
  const runs = [];
  for (let i = 0; i < +RUNS; i++) runs.push(await once());
  const median = (k) => { const v = runs.map((r) => r[k]).filter((x) => typeof x === 'number').sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : undefined; };
  const out = { runs: +RUNS, bundleBytes, bundleGzipBytes: bundleGzip, lazyChunksGzipBytes: lazyChunksGzip, startPlusLargestChunkGzipBytes: bundleGzip + Math.max(0, ...lazyChunksGzip) };
  for (const k of Object.keys(runs[0])) out[k] = median(k);
  console.log(JSON.stringify(out));
  srv.close();
})().catch((e) => { console.error('measure crashed:', e.message.split('\n').slice(0, 4).join(' | ')); srv.close(); process.exit(1); });
