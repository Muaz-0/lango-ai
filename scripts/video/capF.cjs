// Stage E: the moment an answer is right (badge, confetti, points), and a performance note that reads well
// with sample data.
const { open, until, text, state, S, T, fs, path } = require('./lib.cjs');
(async () => {
  const { p, ctx, srv, base } = await open({ dsf: 2 });
  const shot = (n) => p.screenshot({ path: path.join(S, 'shots', n + '.png') });
  await p.goto(base + '/performance'); await until(p, /My performance/); await p.waitForTimeout(1500);
  await p.getByText('Week', { exact: true }).first().click(); await p.waitForTimeout(1200);
  const card = p.getByRole('button', { name: /Nice job|Try a short pause|Mistakes you|spoke more/i }).first();
  const seen = [];
  for (let i = 0; i < 12; i++) { const l = await card.getAttribute('aria-label').catch(() => null); if (!l) break; if (seen.includes(l)) break; seen.push(l); if (/filler words went down|went up from/.test(l)) break; await card.click(); await p.waitForTimeout(900); }
  await p.waitForTimeout(600);
  const { tall } = require('./lib.cjs'); await tall(p, 'performance', ['How can I improve?']);
  console.log('NOTES', JSON.stringify(seen));
  console.log('page errors', p.errs.slice(0, 3), state.log.join(' '));
  await ctx.close(); srv.close();
})().catch((e) => { console.log('FAILED', e.message.slice(0, 800)); process.exit(1); });
