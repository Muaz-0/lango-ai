// Stage C: the other screens of the same demo account, each as one tall picture.
const { open, until, text, state, tall, S, T, fs, path } = require('./lib.cjs');
(async () => {
  fs.rmSync(path.join(S, 'profile'), { recursive: true, force: true });
  fs.cpSync(path.join(S, 'profile-afterB'), path.join(S, 'profile'), { recursive: true });
  const { p, ctx, srv, base } = await open({ dsf: 3 });
  const idx = JSON.parse(fs.readFileSync(path.join(S, 'frames', 'index.json'), 'utf8'));
  const sid = idx.session.split('/session/')[1].split('?')[0];
  const step = process.argv[2] || 'all';
  const go = async (url, re) => { await p.goto(base + url); const ok = await until(p, re); await p.waitForTimeout(1500); if (!ok) console.log('  did not see', re, 'on', url, (await text(p)).slice(0, 200)); };

  await go('/home', /Lina/);
  await tall(p, 'home', ["Today's Mistakes", 'This Week', 'Total mistakes today']);

  await go('/master/' + sid, /Fix each mistake/i);
  await tall(p, 'master', []);
  const why = p.getByLabel(/Why|Explain/i).first();
  console.log('  why buttons:', await p.getByLabel(/Why|Explain/i).count(), await why.getAttribute('aria-label').catch(() => null));
  const wb = await why.boundingBox(); console.log('  why box', JSON.stringify(wb)); fs.writeFileSync(path.join(S, 'shots', 'why.json'), JSON.stringify(wb));
  await why.click(); await p.waitForTimeout(6000);
  await tall(p, 'master-why', []);

  await go('/learn', /Your top mistakes/);
  const d = await p.evaluate(() => JSON.parse(localStorage.getItem('lango:v1')));
  const skills = (d.learning?.skills || []).map((s) => ({ id: s.id, count: s.count, status: s.status }));
  console.log('  skills:', skills.map((s) => `${s.id} x${s.count}`).join(' | '));
  await tall(p, 'learn', ['Your top mistakes', 'Suggested next practice']);
  fs.writeFileSync(path.join(S, 'shots', 'skills.json'), JSON.stringify(skills, null, 1));
  console.log('page errors:', p.errs.length, p.errs.slice(0, 2));
  await ctx.close(); srv.close();
  fs.rmSync(path.join(S, 'profile-afterC'), { recursive: true, force: true });
  fs.cpSync(path.join(S, 'profile'), path.join(S, 'profile-afterC'), { recursive: true });
})().catch((e) => { console.log('FAILED', e.message); process.exit(1); });
