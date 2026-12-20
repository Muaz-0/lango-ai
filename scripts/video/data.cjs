// REAL AI output for the demo account shown in the video (live site, real providers). Saved once and replayed.
const fs = require('fs'); const path = require('path');
const B = 'https://lango-ai-alpha.vercel.app/api/';
const out = (n) => path.join(__dirname, 'data', n + '.json');
async function call(name, p, body) {
  if (fs.existsSync(out(name))) return JSON.parse(fs.readFileSync(out(name), 'utf8'));
  const r = await fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${name} ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  fs.writeFileSync(out(name), JSON.stringify(j, null, 1));
  return j;
}
const T = {
  today: "So yesterday I go to the new cafe with my friend, and, um, we was talking about our jobs. Um, I told her that I am working in this company since three years. She said me that she want to change her work, like, maybe next month. Um, I think she have a good chance, because she is very good in marketing.",
  d1: "Last weekend me and my family was at the beach. The weather were really nice, so we was swimming all day. Um, my brother said me that he want to come again next week.",
  d3: "Today I have a meeting with my team. We was discussing the new project, and my manager said me that I did a good job. Um, I am working here since two years, so, like, it was nice to hear.",
};
(async () => {
  for (const k of Object.keys(T)) {
    const a = await call('analyze-' + k, 'analyze', { transcript: T[k], context: k === 'd3' ? 'professional' : 'casual', target: 'en', lang: 'ar', source: 'voice' });
    console.log(k, 'overall', a.overall, 'grammar', (a.grammar || []).length, 'fillers', (a.fillers || []).map((f) => f.word + ':' + f.count).join(','), 'vocab', (a.vocabulary || []).length, a.engine && a.engine.provider);
    for (const g of a.grammar || []) console.log('   ', g.category, '|', g.quote, '=>', g.fix, '|', (g.explanation || '').slice(0, 60));
  }
  fs.writeFileSync(out('transcripts'), JSON.stringify(T, null, 1));
})().catch((e) => console.log('failed', e.message));
