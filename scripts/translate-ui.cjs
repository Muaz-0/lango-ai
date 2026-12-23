// Fills in the French, Spanish and German interface text from the English wording, using the same AI
// service as the app. Only missing entries are translated; existing ones are kept as reviewed.
// Run: node scripts/translate-ui.cjs            (needs GROQ_API_KEY in the environment or .env.local)
// Then run node scripts/check-i18n.cjs and read the result before shipping.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const lib = path.join(root, 'src', 'lib');

function apiKey() {
  if (process.env.GROQ_API_KEY) return process.env.GROQ_API_KEY.trim();
  const env = fs.readFileSync(path.join(root, '.env.local'), 'utf8');
  const m = env.match(/^GROQ_API_KEY=(.*)$/m);
  if (!m) throw new Error('GROQ_API_KEY is not set');
  return m[1].trim().replace(/^"|"$/g, '');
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

const LANGS = {
  fr: { name: 'French', file: 'i18n-fr.ts', const: 'FR', note: 'Use "tu", friendly and simple. Use French typography: a regular space before ? ! : ;' },
  es: { name: 'Spanish', file: 'i18n-es.ts', const: 'ES', note: 'Use "tú", friendly and simple, neutral Spanish that reads well in Spain and Latin America. Use opening ¿ and ¡.' },
  de: { name: 'German', file: 'i18n-de.ts', const: 'DE', note: 'Use "du", friendly and simple, as modern German apps do. Filler words are "Füllwörter". Keep button labels short.' },
};

const RULES = (L, note) => `You translate the interface of "Lango AI", a mobile app where people practice speaking a language and get coached on grammar, filler words and pronunciation.
Translate each English text into natural ${L} for this app. ${note}
Rules:
- Keep the meaning and tone. Buttons and labels stay short. Text in ALL CAPS stays in all caps.
- Keep every {placeholder} exactly as written, untranslated, for example {n}, {name}, {language}, {url}, {score}.
- Keep these as they are: Lango, Lango AI, iMessage, Groq, Linq, Resend, Whisper, A1 to C2 levels, emails, numbers.
- "English", "Arabic", "French", "Spanish", "German" alone are language names shown as labels: translate them with a capital letter.
- "Fusha (MSA)", "Egyptian", "Levantine", "Gulf" are kinds of Arabic: translate as names of the dialects.
- "pron." is a short form of pronunciation; "x" after a number means "times".
- Never use the long dash or en dash characters. Use commas or periods.
- Do not add quotes, notes or emojis that are not in the English.
Return ONLY a JSON object that maps each English text exactly as given to its ${L} translation.`;

async function translateBatch(key, lang, texts) {
  const { name, note } = LANGS[lang];
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'openai/gpt-oss-120b',
      temperature: 0.2,
      reasoning_effort: 'medium',
      max_tokens: 12000,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: RULES(name, note) },
        { role: 'user', content: JSON.stringify(texts, null, 1) },
      ],
    }),
  });
  if (!r.ok) throw new Error(`Translation failed: ${r.status} ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  return JSON.parse(j.choices[0].message.content);
}

function writeDict(lang, dict) {
  const { name, file, const: c } = LANGS[lang];
  const lines = Object.entries(dict).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
  const out = `// ${name} interface text, keyed by the English wording. Filled by scripts/translate-ui.cjs and reviewed.\nexport const ${c}: Record<string, string> = {\n${lines.join('\n')}\n};\n`;
  fs.writeFileSync(path.join(lib, file), out);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const key = apiKey();
  const english = Object.keys(readDict(path.join(lib, 'i18n-ar.ts'), 'export const AR'));
  for (const lang of Object.keys(LANGS)) {
    const file = path.join(lib, LANGS[lang].file);
    const have = readDict(file, `export const ${LANGS[lang].const}`);
    const todo = english.filter((s) => !(s in have));
    console.log(`${LANGS[lang].name}: ${Object.keys(have).length} kept, ${todo.length} to translate`);
    // Keep the same order as the Arabic dictionary so the files are easy to compare.
    const save = () => {
      const ordered = {};
      for (const s of english) if (s in have) ordered[s] = have[s];
      writeDict(lang, ordered);
    };
    const SIZE = 40;
    for (let i = 0; i < todo.length; i += SIZE) {
      const batch = todo.slice(i, i + SIZE);
      let got;
      for (let tries = 0; !got; tries++) {
        try {
          got = await translateBatch(key, lang, batch);
        } catch (e) {
          // The free tier allows a few thousand tokens a minute, shared with the live app: wait and retry.
          if (!/429/.test(e.message) || tries > 4) throw e;
          console.log('  waiting for the rate limit...');
          await sleep(65000);
        }
      }
      for (const s of batch) if (typeof got[s] === 'string' && got[s].trim()) have[s] = got[s].trim();
      save();
      console.log(`  ${Math.min(i + SIZE, todo.length)}/${todo.length}`);
      if (i + SIZE < todo.length) await sleep(40000);
    }
    save();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
