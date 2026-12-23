import { cors, readBody, sendBad, send, trace } from './_lib/util.js';
import { analyzeSpeech } from './_lib/speech.js';
import { overLimit } from './_lib/rateLimit.js';

/** Longest transcript or text accepted for one analysis, in characters. */
export const MAX_TRANSCRIPT = 20000;

export default async function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  if (req.method === 'OPTIONS') return send(res, 200, {});
  const { info } = trace(req, res, 'analyze');
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  if (await overLimit(req, res, 'analyze')) return;

  try {
    const { transcript, context = 'casual', segments = [], source = 'voice', lang = 'en', target = 'en', variety = 'msa' } = await readBody(req);
    if (!transcript || typeof transcript !== 'string' || transcript.trim().split(/\s+/).length < 3) {
      return send(res, 400, { error: 'Say a little more so there is something to analyze.' });
    }
    // About 12 minutes of speech; the Type screen allows 4,000 characters. More is refused, not cut.
    if (transcript.length > MAX_TRANSCRIPT) {
      return send(res, 413, { error: 'This is too long to check in one go. Please send a shorter part.', code: 'too_long' });
    }
    info.target = target;
    info.chars = transcript.length;
    const out = await analyzeSpeech({ transcript, context, segments: Array.isArray(segments) ? segments : [], source, lang: ['ar', 'fr', 'es', 'de'].includes(lang) ? lang : 'en', target: ['ar', 'fr', 'es', 'de'].includes(target) ? target : 'en', variety: ['msa', 'egy', 'lev', 'gulf'].includes(variety) ? variety : 'msa' });
    info.provider = out.engine?.provider;
    info.model = out.engine?.model;
    return send(res, 200, out);
  } catch (e) {
    if (sendBad(res, e)) return;
    info.code = e?.code || 'unknown';
    console.error('analyze failed', e?.message);
    return send(res, 502, { error: 'Analysis service is busy.', code: e?.code || 'unknown' });
  }
}
