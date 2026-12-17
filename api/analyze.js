import { cors, readBody, send } from './_lib/util.js';
import { analyzeSpeech } from './_lib/speech.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });

  try {
    const { transcript, context = 'casual', segments = [], source = 'voice', lang = 'en', target = 'en', variety = 'msa' } = await readBody(req);
    if (!transcript || typeof transcript !== 'string' || transcript.trim().split(/\s+/).length < 3) {
      return send(res, 400, { error: 'Say a little more so there is something to analyze.' });
    }
    return send(res, 200, await analyzeSpeech({ transcript, context, segments: Array.isArray(segments) ? segments : [], source, lang: ['ar', 'fr', 'es', 'de'].includes(lang) ? lang : 'en', target: ['ar', 'fr', 'es', 'de'].includes(target) ? target : 'en', variety: ['msa', 'egy', 'lev', 'gulf'].includes(variety) ? variety : 'msa' }));
  } catch (e) {
    console.error('analyze failed', e?.message);
    return send(res, 502, { error: 'Analysis service is busy.', code: e?.code || 'unknown' });
  }
}
