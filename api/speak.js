// Reads a corrected sentence aloud so learners can hear how to say it.
import { cors, readBody, send, clean } from './_lib/util.js';
import { synthesizeSpeech, speakable } from './_lib/speech.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  try {
    const { text } = await readBody(req);
    const say = speakable(clean(String(text || '')), 300);
    if (!say) return send(res, 400, { error: 'Nothing to read aloud.' });
    const wav = await synthesizeSpeech(say);
    return send(res, 200, { audio: wav.toString('base64'), mimeType: 'audio/wav', text: say });
  } catch (e) {
    console.error('speak failed', e?.code || e?.message);
    return send(res, 502, { error: 'The voice is busy. Please try again.', code: e?.code || 'unknown' });
  }
}
