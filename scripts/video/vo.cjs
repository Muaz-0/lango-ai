// Narration lines, read by the app's own voice through the live /api/speak (real provider).
const fs = require('fs'); const path = require('path');
const LINES = JSON.parse(fs.readFileSync(path.join(__dirname, 'script.json'), 'utf8'));
const only = process.argv.slice(2);
(async () => {
  for (const l of LINES) {
    if (only.length && !only.includes(l.id)) continue;
    const t = Date.now();
    const r = await fetch('https://lango-ai-alpha.vercel.app/api/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: l.say || l.text, language: 'en' }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.audio) { console.log(l.id, 'FAILED', r.status, JSON.stringify(j).slice(0, 200)); continue; }
    const ext = /mpeg|mp3/.test(j.mimeType) ? 'mp3' : /wav/.test(j.mimeType) ? 'wav' : 'bin';
    fs.writeFileSync(path.join(__dirname, 'vo', `${l.id}.${ext}`), Buffer.from(j.audio, 'base64'));
    console.log(l.id, r.status, j.voice, j.mimeType, `${Date.now() - t} ms`, `spoken: ${JSON.stringify(j.text)}`);
  }
})();
