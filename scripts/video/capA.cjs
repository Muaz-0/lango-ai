// Stage A: a demo learner makes three real recordings in the real app (AI answers are real, replayed).
const { open, until, text, state, S, fs, path } = require('./lib.cjs');
(async () => {
  fs.rmSync(path.join(S, 'profile'), { recursive: true, force: true });
  const { p, ctx, srv, base } = await open({ dsf: 1 });
  const DAY = 864e5;
  await p.goto(base + '/welcome');
  await p.evaluate((now) => {
    localStorage.setItem('lango:tourSeen', '1');
    localStorage.setItem('lango:v1', JSON.stringify({ profile: { name: 'Lina', goal: 'casual', createdAt: now - 9 * 864e5, aiConsent: now, target: 'en', native: 'en', ratingAsked: now, guideSeen: now, legal: { version: '2026-12-22', at: now }, voice: false }, sessions: [], mastery: [], lang: 'en' }));
  }, Date.now());
  for (const which of ['d3', 'd1']) {
    state.which = which;
    await p.goto(base + '/practice');
    await until(p, /Tap the mic and start talking/);
    await p.getByLabel('Start recording').click();
    await until(p, /Listening/);
    await p.waitForTimeout(3500);
    await p.getByLabel('Stop recording').click();
    const ok = await p.waitForURL(/\/session\//, { timeout: 30000 }).then(() => true, () => false);
    console.log(which, 'session saved:', ok, p.url().replace(base, ''));
    await p.waitForTimeout(1500);
  }
  // Move the two recordings to earlier days and let the app rebuild its learning profile from them.
  const ids = await p.evaluate((DAY) => {
    const d = JSON.parse(localStorage.getItem('lango:v1'));
    const ago = [1, 3];
    d.sessions.forEach((s, i) => { const at = new Date(Date.now() - ago[i] * DAY); at.setHours(i ? 18 : 9, i ? 42 : 15, 0, 0); s.createdAt = at.getTime(); });
    delete d.learning;
    localStorage.setItem('lango:v1', JSON.stringify(d));
    return d.sessions.map((s) => [s.id, new Date(s.createdAt).toString().slice(0, 21), s.wordCount, s.analysis.overall, (s.analysis.fillers || []).map((f) => f.word + f.count).join(' ')]);
  }, DAY);
  console.log(JSON.stringify(ids));
  await p.goto(base + '/home'); await until(p, /Lina/); await p.waitForTimeout(2500);
  const d = await p.evaluate(() => JSON.parse(localStorage.getItem('lango:v1')));
  console.log('skills:', (d.learning?.skills || []).map((s) => `${s.id} x${s.count} ${s.status}`).join(' | '));
  console.log('page errors:', p.errs.length, p.errs.slice(0, 2), 'api:', state.log.join(' '));
  await p.screenshot({ path: path.join(S, 'shots', 'A-home.png') });
  await ctx.close(); srv.close();
})().catch((e) => { console.log('FAILED', e.message); process.exit(1); });
