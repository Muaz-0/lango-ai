import { cors, readBody, send, clean } from './_lib/util.js';
import { chatJSON } from './_lib/llm.js';
import { analysisPrompt } from './_lib/prompts.js';

const num = (v, d = null) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
const clamp10 = (v) => Math.max(0, Math.min(10, num(v, 7)));
const arr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

function normalize(j) {
  const s = j.scores || {};
  return {
    overall: Math.round(clamp10(j.overall) * 10) / 10,
    level: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(j.level) ? j.level : null,
    scores: {
      grammar: clamp10(s.grammar),
      vocabulary: clamp10(s.vocabulary),
      fluency: clamp10(s.fluency),
      clarity: clamp10(s.clarity),
    },
    summary: clean(j.summary),
    grammar: arr(j.grammar, 6)
      .map((g) => ({ quote: clean(g.quote), issue: cap(clean(g.issue)), fix: clean(g.fix), explanation: cap(clean(g.explanation)), time: num(g.time) }))
      .filter((g) => g.issue && g.fix),
    vocabulary: arr(j.vocabulary, 4)
      .map((v) => ({ quote: clean(v.quote), better: clean(v.better), explanation: cap(clean(v.explanation)), time: num(v.time) }))
      .filter((v) => v.quote && v.better),
    pronunciation: arr(j.pronunciation, 4)
      .map((p) => ({ word: clean(p.word), tip: cap(clean(p.tip)), time: num(p.time) }))
      .filter((p) => p.word && p.tip),
    strengths: arr(j.strengths, 3).map(clean).filter(Boolean),
    nextStep: cap(clean(j.nextStep)),
    improved: clean(j.improved),
  };
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });

  try {
    const { transcript, context = 'casual', segments = [], source = 'voice' } = await readBody(req);
    if (!transcript || typeof transcript !== 'string' || transcript.trim().split(/\s+/).length < 3) {
      return send(res, 400, { error: 'Say a little more so there is something to analyze.' });
    }
    const { json, provider, model } = await chatJSON(analysisPrompt({ transcript, context, segments, source }));
    const result = normalize(json);

    // Pronunciation tips are only kept for words the speech model actually struggled with,
    // so we never invent problems the learner did not have.
    const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z' ]/g, ' ');
    const unsure = segments.filter((s) => typeof s.confidence === 'number' && s.confidence < 0.75).map((s) => norm(s.text)).join(' ');
    const spoken = norm(transcript);
    result.pronunciation = source === 'text' ? [] : result.pronunciation.filter((p) => {
      const w = norm(p.word).trim();
      return w && spoken.includes(w) && unsure.includes(w);
    });

    // A single long segment gives no useful timing, so hide timestamps instead of showing 0:00.
    if (segments.length < 2) {
      for (const list of [result.grammar, result.vocabulary, result.pronunciation]) for (const item of list) item.time = null;
    }
    return send(res, 200, { ...result, engine: { provider, model } });
  } catch (e) {
    console.error('analyze failed', e?.message);
    return send(res, 502, { error: 'Analysis service is busy.', code: e?.code || 'unknown' });
  }
}
