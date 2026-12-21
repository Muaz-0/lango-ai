import { cors, readBody, sendBad, send, env, trace } from './_lib/util.js';
import { transcribeAudio } from './_lib/speech.js';
import { overLimit } from './_lib/rateLimit.js';

/** Largest recording accepted, in bytes (the hosting already refuses requests over about 4.5 MB). */
export const MAX_AUDIO_BYTES = 3.5 * 1024 * 1024;

export default async function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  if (req.method === 'OPTIONS') return send(res, 200, {});
  const { info } = trace(req, res, 'transcribe');
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  if (await overLimit(req, res, 'transcribe')) return;
  if (!env('GROQ_API_KEY')) return send(res, 503, { error: 'Transcription is not configured', code: 'no_key' });

  try {
    const { audio, mimeType = 'audio/m4a', language = 'en', force = false } = await readBody(req);
    if (!audio || typeof audio !== 'string') return send(res, 400, { error: 'Missing audio' });

    // Checked on the text before decoding, so an oversized upload costs no memory. The app keeps one
    // recording under about 3.3 MB (src/lib/recordingLimit.ts); base64 is 4 characters for 3 bytes.
    if (audio.length > Math.ceil((MAX_AUDIO_BYTES * 4) / 3) + 200) {
      return send(res, 413, { error: 'Recording is too long', code: 'too_large' });
    }
    const base64 = audio.includes(',') ? audio.split(',').pop() : audio;
    const buf = Buffer.from(base64, 'base64');
    info.bytes = buf.length;
    info.mime = String(mimeType).split(';')[0].slice(0, 40);
    if (buf.length < 1000) return send(res, 400, { error: 'Recording is too short', code: 'too_short' });
    if (buf.length > MAX_AUDIO_BYTES) return send(res, 413, { error: 'Recording is too long', code: 'too_large' });

    const out = await transcribeAudio(buf, mimeType, undefined, ['ar', 'fr', 'es', 'de'].includes(language) ? language : 'en', { force: force === true });
    info.audioSec = out.duration;
    info.words = out.words?.length || 0;
    return send(res, 200, out);
  } catch (e) {
    if (sendBad(res, e)) return;
    info.code = e?.code || e?.name || 'error';
    console.error('transcribe failed', e?.message);
    // Groq answers 400 when it cannot decode the file: the recording itself is the problem, not a busy service.
    if (e?.code === 'groq_400') return send(res, 422, { error: 'We could not read this recording. Please record again.', code: e.code });
    if (e?.code?.startsWith?.('groq_')) return send(res, 502, { error: 'Transcription service is busy. Please try again.', code: e.code });
    return send(res, 500, { error: 'Could not transcribe this recording.', code: e?.name === 'AbortError' ? 'timeout' : 'server' });
  }
}
