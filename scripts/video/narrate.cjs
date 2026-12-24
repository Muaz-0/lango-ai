// The narration, read by the app's existing voice provider (Shelled Voice Studio, ElevenLabs eleven_v3). REAL provider.
const fs = require('fs'); const { call } = require('./shelled.cjs');
const [voice, name, tag = ''] = process.argv.slice(2);
const LINES = JSON.parse(fs.readFileSync(__dirname + '/script.json', 'utf8'));
const dir = 'casual, talking to a close friend, relaxed, smiling, natural pauses';
const r = call('render_speech', { lines: LINES.map((l, i) => ({ voice_id: voice, speaker: 'Narrator', direction: dir, text: l.text })), model: 'eleven_v3', language_code: 'en', captions: 'vtt' }, 240);
fs.mkdirSync(__dirname + '/vo', { recursive: true });
let n = 0;
for (const c of r.content || []) {
  if (c.type === 'audio' && c.data) { const f = `${__dirname}/vo/${name}${tag}${n ? '-' + n : ''}.mp3`; fs.writeFileSync(f, Buffer.from(c.data, 'base64')); console.log('AUDIO', c.mimeType, f, Buffer.from(c.data, 'base64').length, 'bytes'); n++; }
  else if (c.type === 'text') { fs.writeFileSync(`${__dirname}/vo/${name}${tag}.txt`, c.text); console.log('TEXT', c.text.slice(0, 2500)); }
  else console.log('OTHER', c.type, JSON.stringify(c).slice(0, 300));
}
if (r.isError) console.log('ERROR FLAG');
