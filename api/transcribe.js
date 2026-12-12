import { cors, readBody, send, clean, env, fetchWithTimeout } from './_lib/util.js';

const EXT = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/ogg': 'ogg', 'audio/aac': 'm4a' };

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  if (!env('GROQ_API_KEY')) return send(res, 503, { error: 'Transcription is not configured' });

  try {
    const { audio, mimeType = 'audio/m4a' } = await readBody(req);
    if (!audio || typeof audio !== 'string') return send(res, 400, { error: 'Missing audio' });

    const base64 = audio.includes(',') ? audio.split(',').pop() : audio;
    const buf = Buffer.from(base64, 'base64');
    if (buf.length < 1000) return send(res, 400, { error: 'Recording is too short' });
    if (buf.length > 20 * 1024 * 1024) return send(res, 413, { error: 'Recording is too long' });

    const type = mimeType.split(';')[0].trim();
    const form = new FormData();
    form.append('file', new Blob([buf], { type }), `speech.${EXT[type] || 'm4a'}`);
    form.append('model', process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo');
    form.append('response_format', 'verbose_json');
    form.append('language', 'en');
    form.append('temperature', '0');
    // Whisper tends to delete fillers. Priming it keeps "um" and "uh" in the text so we can coach on them.
    form.append('prompt', 'Umm, let me think, like, uh, you know, I mean... So, um, yeah. Hmm, mhm.');

    const r = await fetchWithTimeout('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('GROQ_API_KEY')}` },
      body: form,
    }, 50000);

    if (!r.ok) {
      const t = await r.text();
      console.error('transcribe failed', r.status, t.slice(0, 300));
      return send(res, 502, { error: 'Transcription service is busy. Please try again.', code: `groq_${r.status}` });
    }
    const data = await r.json();
    const segments = (data.segments || []).map((s) => ({
      start: Math.round((s.start || 0) * 10) / 10,
      end: Math.round((s.end || 0) * 10) / 10,
      text: clean(s.text),
      confidence: typeof s.avg_logprob === 'number' ? Math.round(Math.exp(s.avg_logprob) * 100) / 100 : null,
    })).filter((s) => s.text);

    return send(res, 200, {
      text: clean(data.text),
      duration: data.duration || null,
      segments,
    });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Could not transcribe this recording.', code: e?.name === 'AbortError' ? 'timeout' : 'server' });
  }
}
