// Stage B: today's recording, captured frame by frame from the real Record screen, then the report.
const { open, until, state, tall, S, fs, path } = require('./lib.cjs');
(async () => {
  fs.rmSync(path.join(S, 'profile'), { recursive: true, force: true });
  fs.cpSync(path.join(S, 'profile-afterA'), path.join(S, 'profile'), { recursive: true });
  const { p, ctx, srv, base } = await open({ dsf: 2 });
  const F = path.join(S, 'frames'); fs.rmSync(F, { recursive: true, force: true }); fs.mkdirSync(F, { recursive: true });
  state.which = 'today';
  await p.goto(base + '/practice');
  await until(p, /Tap the mic and start talking/);
  await p.waitForTimeout(1200);
  await p.screenshot({ path: path.join(S, 'shots', 'rec-idle.png') });
  // Scroll down a little, as a person would, so the mic and the recording notice are in view.
  const index = { pre: [], frames: [], busy: [] };
  let i = 0;
  await p.mouse.move(195, 500);
  const tp = Date.now();
  for (let k = 0; k < 26; k++) {
    // the new Record screen shows the mic without scrolling
    const name = `pre-${String(i++).padStart(3, '0')}.jpg`;
    await p.screenshot({ path: path.join(F, name), type: 'jpeg', quality: 90 });
    index.pre.push({ t: Date.now() - tp, name });
  }
  index.mic = await p.getByLabel('Start recording').boundingBox();
  await p.getByLabel('Start recording').click();
  const t0 = Date.now();
  i = 0;
  while (Date.now() - t0 < 17500) {
    const t = Date.now() - t0;
    const name = `rec-${String(i++).padStart(3, '0')}.jpg`;
    await p.screenshot({ path: path.join(F, name), type: 'jpeg', quality: 90 });
    index.frames.push({ t, name });
  }
  index.stop = await p.getByLabel('Stop recording').boundingBox();
  state.delay = 2600;
  await p.getByLabel('Stop recording').click();
  const t1 = Date.now(); i = 0;
  while (Date.now() - t1 < 2400) {
    const t = Date.now() - t1;
    const name = `busy-${String(i++).padStart(3, '0')}.jpg`;
    await p.screenshot({ path: path.join(F, name), type: 'jpeg', quality: 90 });
    index.busy.push({ t, name });
  }
  const ok = await p.waitForURL(/\/session\//, { timeout: 30000 }).then(() => true, () => false);
  index.session = p.url().replace(base, '');
  console.log('today saved:', ok, index.session, 'frames', index.frames.length, 'busy', index.busy.length);
  await p.waitForTimeout(2000);
  await p.screenshot({ path: path.join(S, 'shots', 'report-top.png') });
  await tall(p, 'report', ['How you did', 'Score breakdown', 'My mistakes', 'Say it better', 'More ways to say it', 'Better word choices', 'Pronunciation', 'Filler words', 'What you did well', 'Tap a colour to fix it.']);
  fs.writeFileSync(path.join(S, 'frames', 'index.json'), JSON.stringify(index, null, 1));
  console.log('page errors:', p.errs.length, p.errs.slice(0, 2));
  await ctx.close(); srv.close();
  fs.rmSync(path.join(S, 'profile-afterB'), { recursive: true, force: true });
  fs.cpSync(path.join(S, 'profile'), path.join(S, 'profile-afterB'), { recursive: true });
})().catch((e) => { console.log('FAILED', e.message); process.exit(1); });
