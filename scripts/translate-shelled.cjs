// Translates interface text that is missing in Arabic, French, Spanish and German with Shelled AI:
// one Shelled LLM swarm, four parallel workers, one per language. Existing entries are kept.
// Run: node scripts/translate-shelled.cjs ["Extra English text" ...]
// Needs SHELLED_LLM_KEY (a key from app.shelled.ai/llm/connect) in the environment or .env.local.
// Then run node scripts/check-i18n.cjs and read the result before shipping.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');
const lib = path.join(root, 'src', 'lib');
const URL = 'https://app.shelled.ai/llm/mcp';

function key() {
  if (process.env.SHELLED_LLM_KEY) return process.env.SHELLED_LLM_KEY.trim();
  const env = fs.existsSync(path.join(root, '.env.local')) ? fs.readFileSync(path.join(root, '.env.local'), 'utf8') : '';
  const m = env.match(/^SHELLED_LLM_KEY=(.*)$/m);
  if (!m) throw new Error('SHELLED_LLM_KEY is not set. Run scripts/set-key.ps1 SHELLED_LLM_KEY first.');
  return m[1].trim().replace(/^"|"$/g, '');
}

const LANGS = {
  ar: { name: 'Arabic', note: 'Clear, friendly Modern Standard Arabic as used in modern apps. Address the learner directly (masculine singular is fine). Use Arabic punctuation where natural.' },
  fr: { name: 'French', file: 'i18n-fr.ts', const: 'FR', note: 'Use "tu", friendly and simple. Use French typography: a regular space before ? ! : ;' },
  es: { name: 'Spanish', file: 'i18n-es.ts', const: 'ES', note: 'Use "tú", friendly and simple, neutral Spanish that reads well in Spain and Latin America.' },
  de: { name: 'German', file: 'i18n-de.ts', const: 'DE', note: 'Use "du", friendly and simple, as modern German apps do. Keep button labels short.' },
};

const task = (lang, texts) => `You translate the interface of "Lango AI", a mobile app where people practice speaking a language and get coached on grammar, filler words and pronunciation.
Translate each English text into ${LANGS[lang].name}. ${LANGS[lang].note}
Rules:
- Keep the meaning and tone. Buttons and labels stay short. Text in ALL CAPS stays in all caps.
- Keep every {placeholder} exactly as written, untranslated, for example {n}.
- Keep these in Latin letters as they are: Lango, Lango AI, Shelled AI.
- Never use the long dash or en dash characters. Use commas or periods.
- Do not add quotes, notes or emojis that are not in the English.
Return ONLY a JSON object that maps each English text exactly as given to its translation, no other text.
${JSON.stringify(texts, null, 1)}`;

let session = null;
let id = 1;
async function rpc(method, params, notify) {
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${key()}` };
  if (session) headers['mcp-session-id'] = session;
  const r = await fetch(URL, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(notify ? {} : { id: id++ }) }) });
  session = r.headers.get('mcp-session-id') || session;
  const text = await r.text();
  if (!r.ok) throw new Error(`Shelled ${r.status}: ${text.slice(0, 200)}`);
  if (notify) return null;
  const line = text.trim().startsWith('{') ? text : (text.match(/^data: (.*)$/m) || [])[1];
  const msg = JSON.parse(line);
  if (msg.error) throw new Error(`Shelled: ${msg.error.message}`);
  return msg.result;
}

function parse(text) {
  const t = String(text || '').replace(/```(?:json)?/g, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  return JSON.parse(t.slice(a, b + 1));
}

const pair = /\n\s*(['"])((?:\\.|(?!\1).)*)\1\s*:\s*\n?\s*(['"])((?:\\.|(?!\3).)*)\3\s*,/g;
const unq = (s) => s.replace(/\\(['"\\])/g, '$1');
function readDict(file, marker) {
  const src = fs.readFileSync(file, 'utf8');
  const body = src.slice(src.indexOf(marker));
  const out = {};
  let m;
  while ((m = pair.exec(body))) out[unq(m[2])] = unq(m[4]);
  pair.lastIndex = 0;
  return out;
}

(async () => {
  let report;
  try { report = execSync('node scripts/check-i18n.cjs', { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { report = String(e.stdout); }
  const arFile = path.join(lib, 'i18n-ar.ts');
  const ar = readDict(arFile, 'export const AR');
  const missing = [...new Set([
    ...report.split(/\r?\n/).map((l) => l.match(/^Missing Arabic for "(.*)" \(/)).filter(Boolean).map((m) => m[1]),
    ...process.argv.slice(2),
  ])].filter((s) => !(s in ar));
  if (!missing.length) return console.log('Nothing to translate.');
  console.log(`Translating ${missing.length} texts into 4 languages with one Shelled swarm...`);

  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'lango-ai-translate', version: '1.0.0' } });
  await rpc('notifications/initialized', {}, true);
  const order = Object.keys(LANGS);
  const result = await rpc('tools/call', { name: 'shelled_swarm', arguments: { tasks: order.map((l) => task(l, missing)), max_tokens: 4000 } });
  if (result.isError) throw new Error(`Shelled: ${result.content?.[0]?.text}`);
  const data = JSON.parse(result.content.find((c) => c.type === 'text').text);
  const got = {};
  for (const r of data.results) {
    const lang = order[r.index];
    if (r.error) throw new Error(`Shelled worker for ${lang} failed: ${r.error}`);
    got[lang] = parse(r.content);
    console.log(`  ${LANGS[lang].name}: ${Object.keys(got[lang]).length} texts, model ${r.model}, ${r.ms} ms`);
  }
  const dash = /[\u2013\u2014]/;
  for (const lang of order) for (const s of missing) {
    const v = got[lang]?.[s];
    if (typeof v !== 'string' || !v.trim()) throw new Error(`No ${LANGS[lang].name} for "${s}"`);
    if (dash.test(v)) got[lang][s] = v.replace(/\s*[\u2013\u2014]\s*/g, ', ');
  }

  // Arabic is the master list: new entries go at the end of the AR dictionary.
  const src = fs.readFileSync(arFile, 'utf8');
  const start = src.indexOf('export const AR');
  const end = src.indexOf('\n};', start);
  const add = missing.map((s) => `  ${JSON.stringify(s)}: ${JSON.stringify(got.ar[s].trim())},`).join('\n');
  fs.writeFileSync(arFile, `${src.slice(0, end)}\n  // Translated by Shelled AI (scripts/translate-shelled.cjs).\n${add}${src.slice(end)}`);

  const english = Object.keys(readDict(arFile, 'export const AR'));
  for (const lang of ['fr', 'es', 'de']) {
    const { name, file, const: c } = LANGS[lang];
    const have = { ...readDict(path.join(lib, file), `export const ${c}`) };
    for (const s of missing) have[s] = got[lang][s].trim();
    const lines = english.filter((s) => s in have).map((s) => `  ${JSON.stringify(s)}: ${JSON.stringify(have[s])},`);
    fs.writeFileSync(path.join(lib, file), `// ${name} interface text, keyed by the English wording. Filled by scripts/translate-ui.cjs and reviewed.\nexport const ${c}: Record<string, string> = {\n${lines.join('\n')}\n};\n`);
  }
  console.log('Done. Planner cost (USD):', data.plannerUsd ?? 0, ' workers:', data.results.map((r) => r.usd ?? '?').join(', '));
})().catch((e) => { console.error(e.message); process.exit(1); });
