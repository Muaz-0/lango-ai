import { cors, readBody, send, env } from './_lib/util.js';
import { transcribeAudio } from './_lib/speech.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  if (!env('GROQ_API_KEY')) return send(res, 503, { error: 'Transcription is not configured' });

  try {
    const { audio, mimeType = 'audio/m4a', language = 'en', force = false } = await readBody(req);
    if (!audio || typeof audio !== 'string') return send(res, 400, { error: 'Missing audio' });

    const base64 = audio.includes(',') ? audio.split(',').pop() : audio;
    const buf = Buffer.from(base64, 'base64');
    if (buf.length < 1000) return send(res, 400, { error: 'Recording is too short' });
    if (buf.length > 20 * 1024 * 1024) return send(res, 413, { error: 'Recording is too long' });

    return send(res, 200, await transcribeAudio(buf, mimeType, undefined, ['ar', 'fr', 'es', 'de'].includes(language) ? language : 'en', { force: force === true }));
  } catch (e) {
    console.error('transcribe failed', e?.message);
    if (e?.code?.startsWith?.('groq_')) return send(res, 502, { error: 'Transcription service is busy. Please try again.', code: e.code });
    return send(res, 500, { error: 'Could not transcribe this recording.', code: e?.name === 'AbortError' ? 'timeout' : 'server' });
  }
}
