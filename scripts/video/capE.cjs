// Stage E: the moment an answer is right (badge, confetti, points), and a performance note that reads well
// with sample data.
const { open, until, text, state, S, T, fs, path } = require('./lib.cjs');
(async () => {
  const { p, ctx, srv, base } = await open({ dsf: 2 });
  const shot = (n) => p.screenshot({ path: path.join(S, 'shots', n + '.png') });
  await p.goto(base + '/performance'); await until(p, /My performance/); await p.waitForTimeout(1500);
  await p.getByText('Week', { exact: true }).first().click(); await p.waitForTimeout(1200);
  const card = p.getByRole('button', { name: /Nice job|filler|went|mistake|spoke/i }).first();
  const seen = [];
  for (let i = 0; i < 12; i++) { const l = await card.getAttribute('aria-label').catch(() => null); if (!l) break; if (seen.includes(l)) break; seen.push(l); await card.click(); await p.waitForTimeout(700); }
  console.log('NOTES', JSON.stringify(seen));
  await p.goto(base + '/learn'); await until(p, /My training plan|Your top mistakes/); await p.waitForTimeout(1200);
  await p.getByRole('button', { name: /^Start practice/ }).click(); await p.waitForTimeout(2500);
  await p.getByRole('button', { name: 'Give me a sentence' }).click(); await p.waitForTimeout(6000);
  const ans = state.last['practice:challenge'];
  console.log('challenge', JSON.stringify(ans).slice(0, 400));
  await p.getByText('Type', { exact: true }).click(); await p.getByRole('textbox').fill((ans && (ans.answer || ans.example)) || 'The kids were playing on the swings.');
  const check = p.getByRole('button', { name: 'Check my answer' });
  await check.scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
  await shot('celebrate/before');
  await check.click();
  if (!(await until(p, /You said it right!|You used it right|Not quite|Almost/, 60000))) console.log('no result');
  for (let i = 0; i < 10; i++) { await shot(`celebrate/c${i}`); await p.waitForTimeout(90); }
  await p.waitForTimeout(2500); await shot('celebrate/after');
  console.log('AFTER', (await text(p)).slice(0, 900), JSON.stringify(state.last['practice:evaluate']));
  console.log('page errors', p.errs.slice(0, 3), state.log.join(' '));
  await ctx.close(); srv.close();
})().catch((e) => { console.log('FAILED', e.message.slice(0, 800)); process.exit(1); });
