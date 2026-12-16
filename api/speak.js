// Reads a corrected sentence aloud so learners can hear how to say it.
import { cors, readBody, send, clean } from './_lib/util.js';
import { synthesizeSpeech, speakable } from './_lib/speech.js';

// Whether the Arabic voice works (its model needs terms accepted on the account). Kept for 10 minutes.
let arCheck = { at: 0, ok: false };

async function arabicVoiceWorks() {
  if (Date.now() - arCheck.at < 10 * 60 * 1000) return arCheck.ok;
  let ok = false;
  try { ok = (await synthesizeSpeech('مرحبا')).length > 1000; } catch {}
  arCheck = { at: Date.now(), ok };
  return ok;
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  try {
    const { text, check } = await readBody(req);
    if (check === 'ar') return send(res, 200, { ok: await arabicVoiceWorks() });
    const say = speakable(clean(String(text || '')), 300);
    if (!say) return send(res, 400, { error: 'Nothing to read aloud.' });
    const wav = await synthesizeSpeech(say);
    return send(res, 200, { audio: wav.toString('base64'), mimeType: 'audio/wav', text: say });
  } catch (e) {
    console.error('speak failed', e?.code || e?.message);
    return send(res, 502, { error: 'The voice is busy. Please try again.', code: e?.code || 'unknown' });
  }
}
