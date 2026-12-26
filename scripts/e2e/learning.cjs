// MOCKED browser test of the personal learning system on a phone-sized screen (390 x 844, touch).
// Every AI answer in this file is a fixed fake, so this proves the app's own behaviour (what it stores,
// when it calls the server, what it shows), NOT the quality of the real models.
// Usage: node scripts/e2e/learning.cjs <web export dir> [speech.wav]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const [ROOT, VOICE] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/learning.cjs <web export dir> [speech.wav]'); process.exit(2); }
const PORT = 9300 + Math.floor(Math.random() * 400);
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const srv = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  r.end(fs.readFileSync(p));
}).listen(PORT);
const URL0 = `http://localhost:${PORT}`;
// Set SHOTS=<dir> to also save screenshots of the main screens.
const SHOTS = process.env.SHOTS;
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(400); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };

let bad = 0, n = 0;
const check = (name, ok, detail) => { n++; if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 700)); };
const DAY = 864e5;
const words = (t) => t.split(' ').map((w, i) => ({ w, s: +(i * 0.4).toFixed(2), e: +(i * 0.4 + 0.35).toFixed(2) }));
const session = (id, ago, transcript, grammar, improved) => ({
  id, createdAt: Date.now() - ago, context: 'casual', source: 'voice', durationSec: 9, transcript, segments: [{ start: 0, end: 9, text: transcript }], words: words(transcript), wordCount: transcript.split(' ').length, target: 'en',
  analysis: { engine: 'ai', overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 6, fluency: 7, clarity: 7 }, summary: 'Clear.', fillers: [], vocabulary: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Agreement', improved, alternatives: [], grammar },
});
const S1 = session('s1', 3 * DAY, 'We was playing football in the park. Yesterday I go to school by bus.',
  [{ quote: 'We was playing football', fix: 'We were playing football', issue: 'Subject-verb agreement', explanation: 'We is plural, so it takes were.', time: 0 }, { quote: 'Yesterday I go to school', fix: 'Yesterday I went to school', issue: 'Past tense', explanation: 'Finished action.', time: 3 }],
  'We were playing football in the park. Yesterday I went to school by bus.');
const S2 = session('s2', 1 * DAY, 'They was working late at the office. My friends was waiting outside for me.',
  [{ quote: 'They was working late', fix: 'They were working late', issue: 'Subject-verb agreement', explanation: 'They is plural.', time: 0 }, { quote: 'My friends was waiting', fix: 'My friends were waiting', issue: 'Subject-verb agreement', explanation: 'Friends is plural.', time: 3 }],
  'They were working late at the office. My friends were waiting outside for me.');
// An account saved by the app as it is in production today: no native language, no learning profile.
const OLD_USER = { profile: { name: 'Sam', goal: 'casual', createdAt: Date.now() - 9 * DAY, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', ratingAsked: Date.now(), voicePromptOff: 1 }, sessions: [S2, S1], mastery: [], lang: 'en' };

const AR_PROMPT = 'كنا نلعب كرة القدم أمس.';
const AR_EASY = 'كانوا سعداء.';
const AR_TOPIC = 'كان أصدقائي في المطار.';
const mock = { calls: [], bodies: [], heard: 'We were playing football yesterday', evalStatus: 200, analysis: null };
const reply = (r, obj, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
function handle(r) {
  const u = new URL(r.request().url()).pathname.replace('/api/', '');
  let body = {};
  try { body = r.request().postDataJSON() || {}; } catch { /* multipart */ }
  mock.calls.push(u + (body.mode ? ':' + body.mode : ''));
  mock.bodies.push({ u, ...body, audio: undefined });
  if (u === 'practice') {
    if (body.mode === 'challenge') {
      if (body.change === 'replace' && body.word === 'كنا') return reply(r, { isTarget: true, note: 'هذه هي الكلمة التي تتدرب عليها.' });
      if (body.change === 'easier') return reply(r, { prompt: AR_EASY, answer: 'They were happy.', topic: body.topic || 'Everyday life' });
      if (body.native === 'en') return reply(r, { prompt: 'Tell me what you and your friends were doing last night.', answer: 'We were watching a film.', topic: 'Friends and sports' });
      if (body.avoid && body.avoid.length) return reply(r, { prompt: AR_TOPIC, answer: 'My friends were at the airport.', topic: body.topic || 'Travel' });
      return reply(r, { prompt: AR_PROMPT, answer: 'We were playing football yesterday.', topic: 'Friends and sports' });
    }
    if (body.mode === 'word') return body.word === 'كنا' ? reply(r, { meaning: '', note: 'هذه هي الكلمة التي تتدرب عليها.', isTarget: true }) : reply(r, { meaning: 'كرة القدم: football', note: '', isTarget: false });
    if (body.mode === 'evaluate') {
      if (mock.evalStatus !== 200) return reply(r, { error: 'The coach is busy. Please try again.' }, mock.evalStatus);
      const a = String(body.answer || '');
      if (/\bwas\b/i.test(a)) return reply(r, { ok: false, meaning: 'yes', target: false, repeated: true, natural: true, part: 'We was', better: 'We were', feedback: 'The meaning is right, but the old form came back.', hint: 'We is more than one person. Which form of be goes with it?' });
      return reply(r, { ok: true, meaning: 'yes', target: true, repeated: false, natural: true, part: '', better: '', feedback: 'Correct, and it sounds natural.', hint: '' });
    }
    if (body.mode === 'explain') return reply(r, { why: 'لأن الفاعل جمع، نستخدم were بدلاً من was.', kind: 'grammar', lang: 'ar' });
  }
  if (u === 'agent' && body.mode === 'translate') return reply(r, { text: 'كنا نلعب كرة القدم في الحديقة.' });
  if (u === 'transcribe') return reply(r, { text: mock.heard, segments: [{ start: 0, end: 4, text: mock.heard }], words: words(mock.heard), detected: 'en', duration: 4 });
  if (u === 'analyze') return reply(r, mock.analysis || { overall: 8, level: 'B1', scores: { grammar: 8, vocabulary: 7, fluency: 7, clarity: 8 }, summary: 'Good.', fillers: [], grammar: [], vocabulary: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Keep going.', improved: mock.heard, alternatives: [], engine: { provider: 'mock', model: 'mock' } });
  return reply(r, { ok: true, transcription: true });
}

async function open(browser, seed, width = 390) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, permissions: ['microphone'], ...(SHOTS ? { deviceScaleFactor: 2 } : null) });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  // The permission question is a card inside the page (the browser's own dialogs are not used for it, and any that
  // appear are counted too). Tests can refuse it with p.answer = 'dismiss'.
  p.dialogs = []; p.answer = 'accept';
  p.on('dialog', (d) => { p.dialogs.push(d.message()); return p.answer === 'accept' ? d.accept() : d.dismiss(); });
  const card = p.getByText('Before Lango coaches you', { exact: true });
  (async () => {
    while (!p.isClosed()) {
      if (await card.isVisible().catch(() => false)) {
        p.dialogs.push('in-page consent');
        await p.getByText(p.answer === 'accept' ? 'I agree' : 'Not now', { exact: true }).last().click().catch(() => {});
        await p.waitForTimeout(300).catch(() => {});
      }
      await new Promise((r) => setTimeout(r, 150));
    }
  })();
  await p.addInitScript((s) => { if (s && !localStorage.getItem('lango:v1')) localStorage.setItem('lango:v1', JSON.stringify(s)); localStorage.setItem('lango:tourSeen', '1'); }, seed);
  await p.route(/\/api\//, handle);
  return p;
}
const text = (p) => p.evaluate(() => document.body.innerText);
const stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lango:v1') || '{}'));
const until = (p, re, ms = 15000) => p.waitForFunction((s) => new RegExp(s[0], s[1]).test(document.body.innerText), [re.source, re.flags], { timeout: ms }).then(() => true, () => false);
const skillOf = (d, id) => (d.learning?.skills || []).find((s) => s.id === id);
const WAS = 'en:agreement:was>were';
const since = (i) => mock.calls.slice(i);

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(VOICE ? [`--use-file-for-fake-audio-capture=${VOICE}`] : [])] });

  console.log('\nA. An existing account keeps working and gets its learning profile');
  let p = await open(browser, OLD_USER);
  await p.goto(`${URL0}/home`);
  await until(p, /Sam/);
  check('existing user lands on Home, not onboarding', /home$/.test(p.url()) && !/Is English your native language/.test(await text(p)), p.url());
  await p.waitForTimeout(1200);
  let d = await stored(p);
  check('both old sessions are still there', d.sessions.length === 2 && d.sessions[0].id === 's2');
  let was = skillOf(d, WAS);
  check('three "was" mistakes from two sessions became one target', !!was && was.count === 3 && was.from.length === 2, was && { count: was.count, from: was.from });
  check('the target starts as something to learn, never mastered', was && (was.status === 'discovered' || was.status === 'learning') && !was.masteredAt && was.attempts.length === 0, was && was.status);
  check('the past tense mistake is a separate target', (d.learning.skills || []).some((s) => s.id === 'en:tense:past'), (d.learning.skills || []).map((s) => s.id));
  await p.reload(); await until(p, /Sam/); await p.waitForTimeout(800);
  d = await stored(p);
  check('reloading does not count the same mistakes twice', skillOf(d, WAS).count === 3 && d.learning.skills.length === 2, d.learning.skills.map((s) => [s.id, s.count]));

  console.log('\nB. Practice tab');
  let mark = mock.calls.length;
  // The tab bar itself: Home also shows "Practice" buttons on its cards.
  await p.getByRole('tab', { name: 'Practice', exact: true }).click();
  await until(p, /Your top mistakes/);
  let t = await text(p);
  check('Practice tab opens from the tab bar', /learn$/.test(p.url()), p.url());
  await shot(p, '1-practice-tab');
  check('shows the top mistake with its real count', /was → were/.test(t) && /Heard 3 times in 2 recordings/.test(t), t.slice(0, 400));
  // The suggestion only shows when it is not already one of today's weak spots (here it is: was → were).
  check('shows today\'s weak spots, without repeating them as a suggestion', /Practice today's weak spots/.test(t) && !/Suggested next practice/.test(t));
  check('no mastered or improving section is invented', !/Mastered skills/.test(t) && !/Improving skills/.test(t));
  check('opening Practice sends nothing to the server', since(mark).length === 0, since(mark));
  check('opening Practice loads no recording', (await p.evaluate(() => document.querySelectorAll('audio').length)) === 0);

  console.log('\nB2. Practice your mistakes: the first card is on top');
  mark = mock.calls.length;
  await p.goto(`${URL0}/mistakes`);
  await until(p, /Start practising/);
  t = await text(p);
  const y = await p.evaluate(() => { const el = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && x.textContent.trim() === 'Start practising'); return el ? Math.round(el.getBoundingClientRect().bottom) : -1; });
  check('the learner\'s own words and the start button are on the first screen', /YOU SAID/.test(t) && /was/.test(t) && y > 0 && y < 700, [y, t.slice(0, 300)]);
  check('the count of each kind is still in sight, from the real recordings', /Your most frequent mistakes/.test(t) && /3 times/.test(t) && /%/.test(t), t.slice(0, 300));
  check('opening the page sends nothing and loads no recording', since(mark).length === 0 && (await p.evaluate(() => document.querySelectorAll('audio').length)) === 0, since(mark));
  await shot(p, '1b-practice-your-mistakes');
  await p.getByText('Start practising', { exact: true }).click();
  await p.waitForURL(/\/skill/, { timeout: 8000 }).catch(() => {});
  await p.getByText('Flip the card', { exact: true }).first().waitFor({ timeout: 8000 }).catch(() => {});
  check('one tap opens the first card, front side up, with nothing sent', /\/skill/.test(p.url()) && /YOU SAID/.test(await text(p)) && since(mark).length === 0, [p.url(), since(mark)]);
  // A small phone, six kinds of mistakes and a filler word that was heard most often.
  {
    const G = [['tense', 'Yesterday I go to school', 'Yesterday I went to school'], ['preposition', 'I am good in maths', 'I am good at maths'], ['agreement', 'We was playing football', 'We were playing football'], ['article', 'I bought new car', 'I bought a new car'], ['structure', 'I like very much pizza', 'I like pizza very much'], ['expression', 'I am agree with you', 'I agree with you']];
    const many = session('m1', DAY, G.map((g) => g[1]).join('. ') + '.', G.map(([category, quote, fix], i) => ({ quote, fix, category, issue: category, explanation: 'x', time: i })), G.map((g) => g[2]).join('. ') + '.');
    many.analysis.fillers = [{ word: 'um', count: 9 }];
    const q = await open(browser, { ...OLD_USER, sessions: [many] }, 320);
    await q.setViewportSize({ width: 320, height: 568 });
    await q.goto(`${URL0}/mistakes`);
    await until(q, /Start practising/);
    await q.waitForTimeout(500);
    const box = await q.evaluate(() => { const el = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && x.textContent.trim() === 'Start practising'); return { bottom: el ? Math.round(el.getBoundingClientRect().bottom) : -1, h: window.innerHeight, side: document.documentElement.scrollWidth - window.innerWidth }; });
    const tq = await text(q);
    const kinds = (tq.match(/\d+ times? · \d+%/g) || []).length;
    check('on a small phone with many kinds the start button is still on the first screen', box.bottom > 0 && box.bottom <= box.h && box.side <= 0 && kinds >= 6, [box, kinds]);
    check('a filler word is never the first card, and is not said to flip', !/YOU SAID\s*\n?\s*um\b/i.test(tq) && /Flip the card to see the right way/.test(tq), tq.slice(0, 400));
    await shot(q, '1c-practice-your-mistakes-small-phone');
    check('no page errors', q.errs.length === 0, q.errs.slice(0, 3));
    await q.context().close();
  }
  await p.goto(`${URL0}/learn`);
  await until(p, /Your top mistakes/);

  console.log('\nC. Native language in settings');
  await p.goto(`${URL0}/profile`);
  await until(p, /Your native language/);
  // The language choices open on tap (Profile keeps them folded).
  await p.getByRole('button', { name: /^Your native language/ }).click();
  await p.getByText('العربية', { exact: true }).first().click();
  await p.waitForTimeout(700);
  d = await stored(p);
  check('native language is saved in the profile', d.profile.native === 'ar', d.profile.native);
  check('the app language is not changed by it', d.lang === 'en' && /Your native language/.test(await text(p)), d.lang);
  check('the language being learned is not changed by it', d.profile.target === 'en');

  console.log('\nD. Practice one target');
  await p.goto(`${URL0}/learn`);
  await until(p, /Your top mistakes/);
  mark = mock.calls.length;
  await p.getByText('was → were').first().click();
  await until(p, /Now use it in a new sentence/);
  t = await text(p);
  check('the card opens on what was said, and keeps the right sentence for the flip', /YOU SAID/.test(t) && /My friends was waiting/.test(t) && !/My friends were waiting/.test(t), t.slice(0, 500));
  check('opening the card sends nothing to the server', since(mark).length === 0, since(mark));
  check('original recording is not faked when it is not on this device', /not on this device|Hear/.test(t));
  await p.getByText('Flip the card', { exact: true }).click();
  await until(p, /لأن الفاعل جمع/);
  t = await text(p);
  check('the flipped card shows the right sentence, with an AI voice that is labelled', /SAY IT LIKE THIS/.test(t) && /My friends were waiting/.test(t) && /AI voice, not yours/.test(t), t.slice(0, 500));
  check('explanation arrives in the native language', /لأن الفاعل جمع/.test(t));
  check('one explanation request, and no exercise generated yet', since(mark).join() === 'practice:explain', since(mark));
  mark = mock.calls.length;
  await p.getByText('Give me a sentence', { exact: true }).click();
  await until(p, new RegExp(AR_PROMPT));
  t = await text(p);
  check('a new sentence in the native language appears on request', t.includes(AR_PROMPT) && since(mark).join() === 'practice:challenge', since(mark));
  check('the English answer is not shown before trying', !/We were playing football yesterday/.test(t));
  await shot(p, '2-target-and-new-sentence');
  let req = mock.bodies[mock.bodies.length - 1];
  check('the request names native language, target language and the target', req.native === 'ar' && req.target === 'en' && req.skill && req.skill.after === 'were', { native: req.native, target: req.target, skill: req.skill });

  console.log('\nE. Words, easier, change');
  mark = mock.calls.length;
  await p.getByText('القدم', { exact: true }).first().click();
  check('tapping a word explains it', await until(p, /football/) && since(mark).join() === 'practice:word', since(mark));
  await p.getByText('كنا', { exact: true }).first().click();
  await until(p, /part you are practicing/);
  t = await text(p);
  check('the target word is explained as the target and not given away', /part you are practicing/.test(t) && /Practice a different target instead/.test(t) && !/Use a simpler word instead/.test(t));
  mark = mock.calls.length;
  await p.getByText('Make it easier', { exact: true }).click();
  check('Make it easier brings a simpler sentence', await until(p, new RegExp(AR_EASY)) && mock.bodies[mock.bodies.length - 1].change === 'easier', since(mark));
  await p.getByText('Change sentence', { exact: true }).first().click();
  await until(p, new RegExp(AR_TOPIC));
  req = mock.bodies[mock.bodies.length - 1];
  check('Change sentence asks for a different one, telling the server what was already used', (await text(p)).includes(AR_TOPIC) && Array.isArray(req.avoid) && req.avoid.length >= 2, req.avoid);

  console.log('\nF. Typed answers');
  await p.getByText('Type', { exact: true }).click();
  mark = mock.calls.length;
  await p.getByLabel('Type your sentence').fill('My friends was at the airport');
  await p.getByText('Check my answer', { exact: true }).click();
  await until(p, /The old habit came back/);
  t = await text(p);
  check('a repeated mistake is named and a hint is given', /The old habit came back/.test(t) && /Which form of be goes with it/.test(t), t.slice(-600));
  check('the full answer is not revealed after one miss', !/My friends were at the airport/.test(t) && !/One way to say it/.test(t));
  check('offers to try again', /Try again/.test(t));
  await p.getByText('Try again', { exact: true }).last().scrollIntoViewIfNeeded().catch(() => {});
  await shot(p, '3-hint-after-a-miss');
  d = await stored(p); was = skillOf(d, WAS);
  check('the wrong attempt is stored with its prompt', was.attempts.length === 1 && was.attempts[0].ok === false && was.attempts[0].via === 'text' && was.attempts[0].prompt === AR_TOPIC && was.wrong === 1, was.attempts[0]);
  mock.evalStatus = 502;
  await p.getByLabel('Type your sentence').fill('My friends were at the airport');
  await p.getByText('Check my answer', { exact: true }).click();
  // "Try again" is already on screen from the miss above, so wait for the error itself.
  await until(p, /coach is busy|went wrong/i);
  d = await stored(p);
  check('a server failure is shown and nothing is recorded for it', skillOf(d, WAS).attempts.length === 1 && /busy|wrong/i.test(await text(p)), (await text(p)).slice(-300));
  mock.evalStatus = 200;
  await p.getByText('Check my answer', { exact: true }).click();
  await until(p, /You used it right/);
  d = await stored(p); was = skillOf(d, WAS);
  t = await text(p);
  check('a correct answer is accepted', /You used it right/.test(t) && was.right === 1 && was.attempts.length === 2, { right: was.right, n: was.attempts.length });
  check('one correct answer does not make it mastered', was.status !== 'mastered' && !was.masteredAt, was.status);
  check('next steps offered: Practice more, Change sentence, I\'m confident, Finish for now', ['Practice more', 'Change sentence', "I'm confident", 'Finish for now'].every((x) => t.includes(x)));

  console.log('\nG. Spoken answer');
  await p.getByText('Practice more', { exact: true }).click();
  await until(p, new RegExp(AR_PROMPT + '|' + AR_TOPIC + '|' + AR_EASY));
  await p.getByText('Speak', { exact: true }).click();
  t = await text(p);
  check('nothing records until the mic is tapped', /Recording starts only when you tap the mic/.test(t) && (await p.getByLabel('Stop and check').count()) === 0);
  mock.heard = 'We were playing football yesterday';
  await p.getByLabel('Record your answer').click();
  await p.getByLabel('Stop and check').waitFor({ timeout: 10000 });
  await p.waitForTimeout(1800);
  mark = mock.calls.length;
  await p.getByLabel('Stop and check').click();
  await until(p, /You used it right/);
  d = await stored(p); was = skillOf(d, WAS);
  const spoken = was.attempts[0];
  check('the spoken answer was transcribed, then checked', since(mark).join() === 'transcribe,practice:evaluate', since(mark));
  check('the spoken attempt keeps a link to its own recording', spoken.via === 'voice' && spoken.ok && typeof spoken.audio === 'string' && spoken.audio.length > 3, spoken);
  check('the learner can replay their own answer', /Hear your answer/.test(await text(p)));
  await p.getByText("I'm confident", { exact: true }).scrollIntoViewIfNeeded().catch(() => {});
  await shot(p, '4-right-answer-next-steps');
  check('two right answers still not mastered', was.right === 2 && was.status !== 'mastered', [was.right, was.status]);

  console.log('\nH. I\'m confident');
  await p.getByText("I'm confident", { exact: true }).click();
  await until(p, /You've got this/);
  t = await text(p);
  check('achievement screen names the target', /You've got this/.test(t) && /using "were" correctly/.test(t), t.slice(0, 300));
  await shot(p, '5-achievement');
  check('saved confirmation appears after the save is verified', await until(p, /Your progress is saved/, 8000));
  await p.waitForURL(/\/practice\?/, { timeout: 8000 }).catch(() => {});
  await until(p, /YOUR LEARNING TARGET/);
  t = await text(p);
  check('then moves to the normal Record screen with the target as a reminder', /\/practice\?/.test(p.url()) && /YOUR LEARNING TARGET/.test(t) && /Try using "were" naturally in your next recording/.test(t), [p.url(), t.slice(0, 300)]);
  check('the microphone did not start by itself', (await p.getByLabel('Stop recording').count()) === 0 && (await p.getByLabel('Start recording').count()) > 0);
  await shot(p, '6-record-with-target');
  d = await stored(p); was = skillOf(d, WAS);
  check('confidence is saved as the learner\'s own signal', typeof was.confidentAt === 'number');
  check('saying "I\'m confident" does not mark it mastered', was.status !== 'mastered' && !was.masteredAt, was.status);

  console.log('\nI. A normal recording with the target as guidance');
  mock.heard = 'Last weekend my friends and I were at the beach. We were playing football for two hours and then we were so tired. My cousins were there too, and they were laughing all day long.';
  await p.getByLabel('Start recording').click();
  await p.getByLabel('Stop recording').waitFor({ timeout: 10000 });
  await p.waitForTimeout(3500);
  await p.getByLabel('Stop recording').click();
  await p.waitForURL(/\/session\//, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(1500);
  d = await stored(p); was = skillOf(d, WAS);
  const newest = d.sessions[0];
  check('the recording was saved as a new session linked to the target', d.sessions.length === 3 && newest.skillId === WAS, [d.sessions.length, newest && newest.skillId, p.url()]);
  check('using it right in free speech is counted as evidence', was.usedRight === 1 && was.attempts[0].via === 'recording' && was.attempts[0].sessionId === newest.id, { usedRight: was.usedRight, a: was.attempts[0] });
  check('still not mastered: all of it happened on one day', was.status !== 'mastered', was.status);
  check('the old sessions were not changed or duplicated', d.sessions.filter((s) => s.id === 's1' || s.id === 's2').length === 2);

  console.log('\nJ. Learning records and before/after');
  mark = mock.calls.length;
  await p.goto(`${URL0}/records`);
  await until(p, /Learning records/);
  t = await text(p);
  check('records list the target with its real state', /was → were/.test(t) && /Recent achievements/.test(t) && /You felt confident with: was → were/.test(t), t.slice(0, 600));
  await shot(p, '7-learning-records');
  await p.getByText('was → were').last().click();
  await until(p, /Before and after, in your own voice/);
  t = await text(p);
  check('progress page shows BEFORE and AFTER', /BEFORE/.test(t) && /AFTER/.test(t) && /Every time you made this mistake/.test(t) && /Every attempt since/.test(t));
  check('AFTER uses the learner\'s own later recording', /Hear yourself say it right/.test(t));
  await shot(p, '8-before-and-after');
  check('it lists all three original mistakes', ['We was playing football', 'They was working late', 'My friends was waiting'].every((x) => t.includes(x)));
  check('records and progress send nothing to the server', since(mark).length === 0, since(mark));
  check('no recording is loaded before a play button is tapped', (await p.evaluate(() => document.querySelectorAll('audio').length)) === 0);

  console.log('\nK. After a full refresh');
  await p.reload();
  await until(p, /Before and after, in your own voice/);
  d = await stored(p); was = skillOf(d, WAS);
  check('everything is still there after a refresh', was.attempts.length === 4 && was.right === 2 && was.usedRight === 1 && typeof was.confidentAt === 'number', { n: was.attempts.length, right: was.right, used: was.usedRight });
  mark = mock.calls.length;
  await p.goto(`${URL0}/skill?id=${encodeURIComponent(WAS)}`);
  await until(p, /Flip the card/);
  await p.getByText('Flip the card', { exact: true }).click();
  await until(p, /لأن الفاعل جمع/);
  await p.waitForTimeout(600);
  check('the saved explanation is reused after a restart, with no new request', /لأن الفاعل جمع/.test(await text(p)) && since(mark).length === 0, since(mark));

  console.log('\nD2. The card: say it, see each word, try again, before and after');
  t = await text(p);
  check('the card records nothing until its mic is tapped', /Your turn\. Tap and say it/.test(t) && (await p.getByLabel('Stop and check').count()) === 0);
  const sayOnCard = async (heard, label) => {
    mock.heard = heard;
    await p.getByLabel(label).click();
    await p.getByLabel('Stop and check').waitFor({ timeout: 10000 });
    await p.waitForTimeout(1500);
    mark = mock.calls.length;
    await p.getByLabel('Stop and check').click();
  };
  await sayOnCard('My friends was waiting', 'Say this sentence');
  await until(p, /ALMOST THERE/);
  t = await text(p);
  d = await stored(p); was = skillOf(d, WAS);
  check('a miss is checked on the device after one transcription, with no other request', since(mark).join() === 'transcribe', since(mark));
  check('a miss shows what was heard, counts the words and offers another try', /What we heard: 3 of 4 words/.test(t) && /The old habit came back/.test(t) && /Try 1/.test(t) && /3\/4/.test(t), t.slice(0, 700));
  check('the colour is explained as words heard, not as pronunciation', /not a score for pronunciation/.test(t));
  check('the miss is saved as a repeated sentence with its recording', was.attempts[0].via === 'repeat' && was.attempts[0].ok === false && typeof was.attempts[0].audio === 'string', was.attempts[0]);
  const rightBefore = was.right;
  await sayOnCard('My friends were waiting', 'Say this sentence');
  await until(p, /You fixed it/);
  t = await text(p);
  d = await stored(p); was = skillOf(d, WAS);
  check('saying it right lists both tries and celebrates', /Try 1/.test(t) && /Try 2/.test(t) && /4\/4/.test(t), t.slice(0, 700));
  check('the right try is saved with its recording and counts once', was.attempts[0].via === 'repeat' && was.attempts[0].ok && typeof was.attempts[0].audio === 'string' && was.right === rightBefore + 1, [was.attempts[0], was.right]);
  check('saying the sentence back does not make the target mastered', was.status !== 'mastered' && /only counts as mastered after you use it right in new sentences/.test(t), was.status);
  check('before and after is not offered when the first recording is not on this device', !/Hear the difference/.test(t));
  await shot(p, '4b-card-fixed');

  console.log('\nD3. The end of a practice: today, in your own voice');
  mark = mock.calls.length;
  await p.getByText('Listen to how far you came today', { exact: true }).click({ timeout: 8000 });
  await until(p, /Cards today/);
  await p.waitForTimeout(600);
  t = await text(p);
  check('it counts only what was really practised today', /1\s*Cards today/.test(t) && /1\s*Said right/.test(t) && /0\s*Right on the first try/.test(t) && /Right after 2 tries/.test(t), t.slice(0, 500));
  check('it shows the sentence that was on the card, not another sentence of the same habit', /My friends was waiting/.test(t) && /My friends were waiting/.test(t) && !/playing football/.test(t), t.slice(0, 500));
  d = await stored(p); was = skillOf(d, WAS);
  check('each try is saved with the sentence it was for', was.attempts.filter((a) => a.via === 'repeat').every((a) => a.card && a.card.fix === 'My friends were waiting'), was.attempts.map((a) => a.card));
  check('it says the recordings are the learner\'s own and that this is not mastery', /Every recording here is your own voice/.test(t) && /only counts as mastered after you use it right in new sentences/.test(t));
  check('with one recording there is no "play all" button, and nothing was requested or played', !/Play all my fixes in a row/.test(t) && since(mark).length === 0, since(mark));
  check('the right recording of today can be played', (await p.getByLabel('Hear your correct version').count()) === 1);
  await shot(p, '4c-today');
  check('no page errors in the whole journey', p.errs.length === 0, p.errs.slice(0, 3));
  await p.context().close();

  console.log('\nL. Paragraph Mastery: explanation and translation icons');
  p = await open(browser, { ...OLD_USER, profile: { ...OLD_USER.profile, native: 'ar' } });
  mark = mock.calls.length;
  await p.goto(`${URL0}/master/s1`);
  await p.getByLabel('Why this correction').first().waitFor({ timeout: 20000 });
  await p.waitForTimeout(800);
  t = await text(p);
  check('the three steps are still there', /Fix each mistake/i.test(t) && /Read it all/i.test(t) && /Hear the difference/i.test(t), t.slice(0, 300));
  check('nothing is translated or explained when the page loads', since(mark).filter((c) => /translate|explain|practice/.test(c)).length === 0, since(mark));
  mark = mock.calls.length;
  await p.getByLabel('Why this correction').first().click();
  await until(p, /لأن الفاعل جمع/);
  check('the lightbulb opens an explanation in the native language', /لأن الفاعل جمع/.test(await text(p)) && since(mark).join() === 'practice:explain', since(mark));
  await p.getByLabel('Why this correction').first().click();
  await p.waitForTimeout(300);
  await p.getByLabel('Why this correction').first().click();
  await p.waitForTimeout(600);
  check('opening the same explanation again sends no new request', since(mark).join() === 'practice:explain' && /لأن الفاعل جمع/.test(await text(p)), since(mark));
  mark = mock.calls.length;
  await p.getByLabel('Translate this sentence').first().click();
  await until(p, /كنا نلعب كرة القدم في الحديقة/);
  t = await text(p);
  check('the languages icon translates only that sentence, labelled with the language', /كنا نلعب كرة القدم في الحديقة/.test(t) && /In العربية/.test(t) && since(mark).join() === 'agent:translate', [since(mark), t.slice(0, 200)]);
  check('the translation request asks for the native language, not the app language', mock.bodies[mock.bodies.length - 1].to === 'ar', mock.bodies[mock.bodies.length - 1]);
  await shot(p, '9-paragraph-mastery-icons');
  await p.getByLabel('Close').first().click();
  await p.waitForTimeout(300);
  check('the translation can be closed', !/كنا نلعب كرة القدم في الحديقة/.test(await text(p)));
  await p.getByLabel('Translate this sentence').first().click();
  await p.waitForTimeout(600);
  check('reopening the translation uses the saved one', since(mark).join() === 'agent:translate' && /كنا نلعب كرة القدم في الحديقة/.test(await text(p)), since(mark));
  await p.reload();
  await p.getByLabel('Translate this sentence').first().waitFor({ timeout: 20000 });
  mark = mock.calls.length;
  await p.getByLabel('Translate this sentence').first().click();
  await p.getByLabel('Why this correction').first().click();
  await p.waitForTimeout(800);
  check('after a refresh both come from storage with no request', since(mark).length === 0, since(mark));
  check('no page errors', p.errs.length === 0, p.errs.slice(0, 3));
  await p.context().close();

  console.log('\nL2. Finishing Paragraph Mastery: saved confirmation, failure, repeat');
  p = await open(browser, { ...OLD_USER, profile: { ...OLD_USER.profile, native: 'en' } });
  await p.goto(`${URL0}/master/s1`);
  await p.getByText('Flip the card', { exact: true }).first().waitFor({ timeout: 20000 });
  t = await text(p);
  check('the paragraph is shown as it was said, with one card on top of the deck', /YOUR PARAGRAPH, AS YOU SAID IT/.test(t) && /Card 1 of 2/.test(t) && (await p.getByText('Flip the card', { exact: true }).count()) === 1, t.slice(0, 300));
  await shot(p, '10-paragraph-deck-front');
  mark = mock.calls.length;
  for (const [i, fix] of ['We were playing football', 'Yesterday I went to school'].entries()) {
    mock.heard = fix;
    await p.getByText('Flip the card', { exact: true }).first().click(); await p.waitForTimeout(700);
    if (i === 0) check('flipping a paragraph card sends nothing', since(mark).length === 0, since(mark));
    const rec = p.getByLabel('Record the right version', { exact: true }).first();
    if (!(await rec.waitFor({ timeout: 15000 }).then(() => 1, () => 0))) break;
    await rec.scrollIntoViewIfNeeded(); await rec.click();
    await p.getByLabel('Stop and check').first().waitFor({ timeout: 10000 }); await p.waitForTimeout(1500);
    await p.getByLabel('Stop and check').first().click(); await p.waitForTimeout(2500);
    if (i === 0) {
      await shot(p, '10-paragraph-card-fixed');
      check('after a right try the next card is offered', /1 of 2 fixed/.test(await text(p)));
      await p.getByText('Next card', { exact: true }).click({ timeout: 8000 }); await p.waitForTimeout(600);
      check('the deck moves to the second card, front side up', /Card 2 of 2/.test(await text(p)) && (await p.getByText('Flip the card', { exact: true }).count()) === 1);
    }
  }
  d = await stored(p);
  check('saying a fix right also counts for its learning target', (skillOf(d, WAS)?.attempts || []).some((a) => a.via === 'repeat' && a.ok), skillOf(d, WAS)?.attempts);
  await p.getByText('Next: read the whole paragraph', { exact: true }).click({ timeout: 8000 });
  const readAloud = async (heard = S1.analysis.improved) => {
    mock.heard = heard;
    const start = p.getByLabel('Start reading').first();
    await start.waitFor({ timeout: 10000 }); await start.scrollIntoViewIfNeeded(); await start.click();
    await p.getByLabel('Stop reading').first().waitFor({ timeout: 10000 }).catch(() => {});
    await p.waitForTimeout(4000);
    if (await p.getByLabel('Stop reading').count()) await p.getByLabel('Stop reading').first().click();
  };
  // One part is said the old way: only its card comes back, the part that was right does not.
  await readAloud('We was playing football in the park. Yesterday I went to school by bus.');
  const back = await until(p, /Only this card comes back/, 20000);
  t = await text(p);
  check('a part read the old way brings back only its own card', back && (await p.getByText('Practise this card', { exact: true }).count()) === 1 && !/Your completed practice has been saved/.test(t), t.slice(-500));
  d = await stored(p);
  check('nothing is saved as mastered after a paragraph with a miss', !d.mastery.some((m) => m.status === 'mastered'), d.mastery.map((m) => m.status));
  await shot(p, '10-only-this-card-comes-back');
  await p.getByText('Practise this card', { exact: true }).click(); await p.waitForTimeout(800);
  t = await text(p);
  check('it opens that card and no other', /Card 1 of 2/.test(t) && /We was playing football/.test(t), t.slice(0, 300));
  await p.getByText('Next: read the whole paragraph', { exact: true }).click({ timeout: 8000 });
  // The device refuses to store anything, as it does when it is full.
  await p.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'lango:v1') throw new DOMException('full', 'QuotaExceededError'); return window.__set.call(this, k, v); }; });
  await readAloud();
  const failed = await until(p, /We could not save this on your device/, 20000);
  t = await text(p);
  check('when saving fails, it says so instead of claiming it was saved', failed && !/Your completed practice has been saved/.test(t) && /Try again/.test(t), t.slice(-500));
  await p.evaluate(() => { Storage.prototype.setItem = window.__set; });
  await p.getByText('Try again', { exact: true }).last().click();
  const savedOk = await until(p, /Your completed practice has been saved!/, 10000);
  t = await text(p);
  d = await stored(p);
  check('Try again saves it, and only then the confirmation appears', savedOk && d.mastery.length === 1 && d.mastery[0].status === 'mastered' && !!d.mastery[0].completedAt, d.mastery.map((m) => [m.status, m.completedAt]));
  check('completion offers Back to Home, records and Repeat', ['Back to Home', 'See it in my records', 'Repeat the paragraph challenge'].every((x) => t.includes(x)));
  await shot(p, '11-completed-practice-saved');
  await p.getByText('Repeat the paragraph challenge', { exact: true }).click();
  await readAloud();
  await until(p, /Your completed practice has been saved!/, 20000);
  d = await stored(p);
  check('repeating does not create a second record or a second session', d.mastery.length === 1 && d.sessions.length === 2 && (d.mastery[0].rounds || 1) >= 2, [d.mastery.length, d.sessions.length, d.mastery[0].rounds]);

  console.log('\nL3. Reading the paragraph: the words follow the voice (the browser\'s speech recogniser is imitated here)');
  // An imitation of the browser's recogniser that says what the test tells it to, one part at a time.
  await p.evaluate(() => {
    const Fake = function () { window.__rec = this; };
    Fake.prototype.start = function () {};
    Fake.prototype.stop = function () { window.__stopped = true; this.onend && this.onend(); };
    Fake.prototype.abort = function () { window.__stopped = true; };
    window.SpeechRecognition = Fake; window.webkitSpeechRecognition = Fake;
    window.__say = (textSoFar, final) => window.__rec.onresult({ results: [Object.assign([{ transcript: textSoFar }], { isFinal: final })] });
  });
  await p.getByText('Repeat the paragraph challenge', { exact: true }).click();
  mark = mock.calls.length;
  mock.heard = S1.analysis.improved;
  await p.getByLabel('Start reading').first().click();
  await until(p, /0 of 14 words/);
  check('before the first word it invites the reader to start', /0 of 14 words/.test(await text(p)), (await text(p)).slice(0, 400));
  await p.evaluate(() => window.__say('We were playing football in the park.', true)); await p.waitForTimeout(500);
  t = await text(p);
  check('after the first sentence the count has moved and its fix turned green', /7 of 14 words/.test(t) && /Past the middle/.test(t) && /1 of 2 fixes green/.test(t), t.slice(0, 500));
  check('following the voice sends nothing while reading', since(mark).length === 0, since(mark));
  await shot(p, '12-paragraph-follows-the-voice');
  await p.evaluate(() => window.__say('We were playing football in the park. Yesterday I went to school by', false)); await p.waitForTimeout(400);
  check('near the end it says so', /Almost at the end/.test(await text(p)));
  await p.evaluate(() => window.__say('We were playing football in the park. Yesterday I went to school by bus.', true)); await p.waitForTimeout(300);
  await p.getByLabel('Stop reading').first().click();
  const again = await until(p, /Your completed practice has been saved!/, 20000);
  check('a paragraph followed live to the end is accepted without another check', again && !since(mark).includes('transcribe'), since(mark));
  await p.getByText('See it in my records', { exact: true }).click();
  await p.waitForURL(/\/library\/s1/, { timeout: 8000 }).catch(() => {});
  check('the completed paragraph opens from the records', /\/library\/s1/.test(p.url()), p.url());
  await p.goBack(); await p.getByText('Back to Home', { exact: true }).click({ timeout: 8000 });
  await p.waitForURL(/\/home/, { timeout: 8000 }).catch(() => {});
  check('Back to Home goes home', /\/home/.test(p.url()), p.url());
  check('no page errors', p.errs.length === 0, p.errs.slice(0, 3));
  await p.context().close();

  console.log('\nP. Cases from the Mobile Performance Guardian review');
  // Someone who agreed to the AI notice before it changed has to be asked again before any sentence is sent.
  const ASK_AGAIN = { ...OLD_USER, profile: { ...OLD_USER.profile, native: 'ar', aiConsent: Date.UTC(2026, 10, 1) } };
  p = await open(browser, ASK_AGAIN);
  p.answer = 'dismiss';
  await p.goto(`${URL0}/learn`);
  await until(p, /Your top mistakes/);
  mark = mock.calls.length;
  await p.getByText('was → were').first().click();
  await until(p, /Now use it in a new sentence/);
  await p.waitForTimeout(1500);
  t = await text(p);
  check('opening a target sends nothing before permission is given', since(mark).length === 0 && p.dialogs.length === 0 && /Flip the card/.test(t), [since(mark), p.dialogs.length]);
  await p.getByText('Flip the card', { exact: true }).click();
  await p.waitForTimeout(1200);
  t = await text(p);
  check('flipping the card sends nothing before permission is given', since(mark).length === 0 && p.dialogs.length === 0 && /Explain this correction/.test(t), [since(mark), p.dialogs.length]);
  await p.getByText('Explain this correction', { exact: true }).click();
  await p.waitForTimeout(1200);
  check('the explanation asks for permission, and refusing sends nothing', p.dialogs.length === 1 && since(mark).length === 0 && /Explain this correction/.test(await text(p)), [since(mark), p.dialogs.length]);
  await p.goto(`${URL0}/master/s1`);
  await p.getByLabel('Why this correction').first().waitFor({ timeout: 20000 });
  await p.getByLabel('Why this correction').first().click();
  await p.waitForTimeout(1000);
  await p.getByLabel('Translate this sentence').first().click();
  await p.waitForTimeout(1000);
  check('the lightbulb and the translate icon also ask first, and refusing sends nothing', p.dialogs.length === 3 && since(mark).length === 0, [since(mark), p.dialogs.length]);
  p.answer = 'accept';
  await p.getByLabel('Why this correction').first().click();
  const explained = await until(p, /لأن الفاعل جمع/);
  d = await stored(p);
  check('after agreeing, the explanation is fetched and the permission is remembered', explained && since(mark).join() === 'practice:explain' && d.profile.aiConsent > Date.now() - 60000, [since(mark), d.profile.aiConsent]);
  await p.waitForTimeout(600);
  await p.goto(`${URL0}/home`);
  await p.waitForTimeout(1500);
  t = await text(p);
  check('reading an explanation does not make Home say a paragraph is half fixed', !/Finish fixing your last paragraph/.test(t), t.slice(0, 400));
  check('no page errors', p.errs.length === 0, p.errs.slice(0, 3));
  await p.context().close();

  // A spoken answer that runs into the 30 second limit is still checked.
  p = await open(browser, { ...OLD_USER, profile: { ...OLD_USER.profile, native: 'ar' } });
  await p.goto(`${URL0}/learn`);
  await until(p, /Your top mistakes/);
  await p.getByText('was → were').first().click();
  await p.getByText('Give me a sentence', { exact: true }).click({ timeout: 15000 });
  await until(p, new RegExp(AR_PROMPT));
  await p.getByText('Speak', { exact: true }).click();
  mock.heard = 'We were playing football yesterday';
  mark = mock.calls.length;
  await p.getByLabel('Record your answer').click();
  await p.getByLabel('Stop and check').waitFor({ timeout: 10000 });
  const checkedAtLimit = await until(p, /You used it right/, 45000);
  d = await stored(p);
  check('an answer that reaches the time limit is checked and saved, not thrown away', checkedAtLimit && since(mark).join() === 'transcribe,practice:evaluate' && (skillOf(d, WAS)?.attempts || []).some((a) => a.via === 'voice' && a.ok), [since(mark), skillOf(d, WAS)?.attempts?.length]);
  check('no page errors', p.errs.length === 0, p.errs.slice(0, 3));
  await p.context().close();

  console.log('\nM. New user onboarding');
  p = await open(browser, null);
  await p.goto(`${URL0}/`);
  const asked = await until(p, /Is English your native language\?/, 20000);
  // Setup asks one question at a time: the name first, then the language, then the native language.
  if (!asked) { const nameBox = p.getByPlaceholder('Your first name'); if (await nameBox.count()) await nameBox.fill('Sam'); for (let i = 0; i < 3 && !(await until(p, /Is English your native language\?/, 1500)); i++) await p.getByText('Next', { exact: true }).first().click().catch(() => {}); }
  if (!(await until(p, /Is English your native language\?/, 1000))) { for (const label of ['Get started', 'Continue', 'Next', 'Start']) { const b = p.getByText(label, { exact: true }); if (await b.count()) { await b.first().click().catch(() => {}); if (await until(p, /Is English your native language\?/, 3000)) break; } } }
  t = await text(p);
  check('a new user is asked "Is English your native language?"', /Is English your native language\?/.test(t) && /Yes, English is my native language/.test(t) && /No, English is not my native language/.test(t), t.slice(0, 400));
  await p.getByText('No, English is not my native language', { exact: true }).click();
  await until(p, /What is your native language\?/);
  t = await text(p);
  check('choosing No asks which language, from the supported ones', /What is your native language\?/.test(t) && ['العربية', 'Français', 'Español', 'Deutsch'].every((x) => t.includes(x)));
  await shot(p, '10-native-language-question');
  check('no page errors', p.errs.length === 0, p.errs.slice(0, 3));
  await p.context().close();

  console.log('\nN. Native English speaker');
  p = await open(browser, { ...OLD_USER, profile: { ...OLD_USER.profile, native: 'en' } });
  await p.goto(`${URL0}/skill?id=${encodeURIComponent(WAS)}`);
  await until(p, /Now use it in a new sentence/);
  await p.getByText('Give me a sentence', { exact: true }).click();
  await until(p, /Tell me what you and your friends were doing/);
  req = mock.bodies.filter((b) => b.mode === 'challenge').pop();
  check('a native English speaker gets an English situation, not a translation', req.native === 'en' && /ANSWER IN ONE SENTENCE/.test(await text(p)), req.native);
  await p.getByText('Finish for now', { exact: true }).first().click().catch(() => {});
  await p.context().close();

  console.log('\nO. New user with no history');
  p = await open(browser, { profile: OLD_USER.profile, sessions: [], mastery: [], lang: 'en' });
  await p.goto(`${URL0}/learn`);
  await until(p, /Your practice starts with your voice/);
  t = await text(p);
  check('empty Practice tab explains itself and invents nothing', /Your practice starts with your voice/.test(t) && !/Heard/.test(t) && !/Mastered skills/.test(t));
  await p.goto(`${URL0}/records`);
  await until(p, /Nothing recorded here yet/);
  check('empty records invent nothing', /Nothing recorded here yet/.test(await text(p)));
  await p.context().close();

  console.log(`\n${n - bad} of ${n} checks passed${bad ? `, ${bad} FAILED` : ''}  (all AI answers mocked)`);
  await browser.close(); srv.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('test crashed:', e.message.split('\n')[0]); srv.close(); process.exit(1); });
