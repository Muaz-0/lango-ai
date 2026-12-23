// Checks the translations: every English text the app shows has an Arabic, French, Spanish and German version,
// placeholders match, and no long dashes slip in. Run: node scripts/check-i18n.cjs
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'src');
const i18n = fs.readFileSync(path.join(src, 'lib', 'i18n-ar.ts'), 'utf8');

// Read the dictionary.
const dict = {};
const body = i18n.slice(i18n.indexOf('export const AR'));
const pair = /\n\s*(['"])((?:\\.|(?!\1).)*)\1\s*:\s*\n?\s*(['"])((?:\\.|(?!\3).)*)\3\s*,/g;
let m;
while ((m = pair.exec(body))) dict[m[2].replace(/\\(['"])/g, '$1')] = m[4].replace(/\\(['"])/g, '$1');

const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|jsx?)$/.test(f) && !p.endsWith('i18n.ts') && !p.endsWith('i18n-ar.ts')) files.push(p);
  }
})(src);

const used = new Map();
const note = (s, where) => { if (!used.has(s)) used.set(s, where); };
const looksLikeText = (s) => /\s/.test(s) || /^[A-Z]/.test(s) || /[.?!]$/.test(s);
const literals = (chunk) => {
  const out = [];
  const re = /(['"])((?:\\.|(?!\1).)*)\1/g;
  let x;
  while ((x = re.exec(chunk))) out.push(x[2].replace(/\\(['"])/g, '$1'));
  return out;
};

for (const file of files) {
  const code = fs.readFileSync(file, 'utf8');
  const rel = path.relative(root, file);
  // Text passed to t( ) or tr( ): take the first argument, up to a top level comma.
  const call = /\b(?:t|tr)\(/g;
  while ((m = call.exec(code))) {
    let depth = 1, i = m.index + m[0].length, start = i, quote = null;
    for (; i < code.length && depth; i++) {
      const c = code[i];
      if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
      if (c === "'" || c === '"' || c === '`') quote = c;
      else if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') depth--;
      else if (c === ',' && depth === 1) break;
    }
    for (const s of literals(code.slice(start, i))) if (s && looksLikeText(s)) note(s, rel);
  }
  // Text kept in lists and translated where it is shown.
  for (const key of ['label', 'title', 'desc', 'body', 'issue', 'explanation']) {
    const re = new RegExp(`\\b${key}:\\s*(['"])((?:\\\\.|(?!\\1).)*)\\1`, 'g');
    while ((m = re.exec(code))) {
      const s = m[2].replace(/\\(['"])/g, '$1');
      if (looksLikeText(s) && !/samples\.ts$/.test(file) || (key === 'title' && /samples\.ts$/.test(file))) note(s, rel);
    }
  }
  if (/analysis\.ts$/.test(file)) {
    const re = /explanation:\s*(['"])((?:\\.|(?!\1).)*)\1/g;
    while ((m = re.exec(code))) note(m[2].replace(/\\(['"])/g, '$1'), rel);
  }
}

// Text the server can send back, shown through FriendlyError.
for (const f of ['analyze.js', 'transcribe.js', 'speak.js', 'feedback.js']) {
  const code = fs.readFileSync(path.join(root, 'api', f), 'utf8');
  const re = /error:\s*'([^']+)'/g;
  while ((m = re.exec(code))) if (m[1] !== 'Use POST') note(m[1], `api/${f}`);
}

// Language names written in their own language, shown as they are.
const IGNORE = new Set(['Lango AI', 'SMTWTFS', 'Français', 'Español', 'Deutsch']);
const problems = [];
for (const [s, where] of used) {
  if (IGNORE.has(s)) continue;
  if (!(s in dict)) problems.push(`Missing Arabic for "${s}" (${where})`);
}
for (const [en, ar] of Object.entries(dict)) {
  // Arabic may leave a number out (for example "one session"), but must never invent one.
  const extra = (ar.match(/\{\w+\}/g) || []).filter((v) => !en.includes(v));
  if (extra.length) problems.push(`Unknown placeholder ${extra.join(' ')} in Arabic for "${en}"`);
  if (/[\u2013\u2014]/.test(en + ar)) problems.push(`Long dash in "${en}"`);
  if (!ar.trim()) problems.push(`Empty Arabic for "${en}"`);
}

// French, Spanish and German: every text the Arabic dictionary has, with the same placeholders.
for (const [file, name, marker] of [['i18n-fr.ts', 'French', 'export const FR'], ['i18n-es.ts', 'Spanish', 'export const ES'], ['i18n-de.ts', 'German', 'export const DE']]) {
  const code = fs.readFileSync(path.join(src, 'lib', file), 'utf8');
  const other = {};
  const re = new RegExp(pair.source, 'g');
  const part = code.slice(code.indexOf(marker));
  while ((m = re.exec(part))) other[m[2].replace(/\\(['"])/g, '$1')] = m[4].replace(/\\(['"])/g, '$1');
  for (const [s] of used) if (!IGNORE.has(s) && !(s in other)) problems.push(`Missing ${name} for "${s}"`);
  for (const [en, tx] of Object.entries(other)) {
    const want = (en.match(/\{\w+\}/g) || []).sort().join();
    const got = (tx.match(/\{\w+\}/g) || []).sort().join();
    if (want !== got) problems.push(`Placeholders differ in ${name} for "${en}": ${got || 'none'}`);
    if (/[\u2013\u2014]/.test(tx)) problems.push(`Long dash in ${name} for "${en}"`);
    if (!tx.trim()) problems.push(`Empty ${name} for "${en}"`);
  }
  console.log(`${Object.keys(other).length} ${name} entries.`);
}

console.log(`${Object.keys(dict).length} Arabic entries, ${used.size} texts used in the app.`);
if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log('Every text has an Arabic, French, Spanish and German version.');
