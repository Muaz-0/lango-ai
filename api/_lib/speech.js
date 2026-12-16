// Speech to text and coaching, shared by the app endpoints and the iMessage coach.
import { clean, env, fetchWithTimeout } from './util.js';
import { chatJSON } from './llm.js';
import { analysisPrompt, arabicAnalysisPrompt, romanceAnalysisPrompt } from './prompts.js';

const EXT = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/aac': 'm4a', 'audio/x-caf': 'caf' };

export class SpeechError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

// Whisper drops hesitations unless the prompt shows them. Each language gets its own primer.
const PRIMERS = {
  en: 'Umm, let me think, like, uh, you know, I mean... So, um, yeah. Hmm, mhm.',
  ar: 'اممم، يعني، آآ... طيب، يعني، خليني أفكر... ممم، إيه.',
  fr: 'Euh, bon, alors... ben, tu vois, genre, euh... Hmm, du coup, voilà.',
  es: 'Eh, bueno, este... o sea, pues, ¿sabes?, ehh... Mmm, tipo, vale.',
};

/** Sends audio to Whisper on Groq and returns { text, duration, segments }. */
export async function transcribeAudio(buf, mimeType = 'audio/m4a', filename, language = 'en') {
  const lang = PRIMERS[language] ? language : 'en';
  if (!env('GROQ_API_KEY')) throw new SpeechError('Transcription is not configured', 'no_key');
  const type = String(mimeType).split(';')[0].trim();
  const form = new FormData();
  form.append('file', new Blob([buf], { type }), filename || `speech.${EXT[type] || 'm4a'}`);
  form.append('model', process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo');
  form.append('response_format', 'verbose_json');
  form.append('language', lang);
  form.append('temperature', '0');
  // Whisper tends to delete fillers. Priming it keeps "um" and "uh" in the text so we can coach on them.
  form.append('prompt', PRIMERS[lang]);

  const r = await fetchWithTimeout('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('GROQ_API_KEY')}` },
    body: form,
  }, 50000);
  if (!r.ok) {
    console.error('transcribe failed', r.status, (await r.text()).slice(0, 300));
    throw new SpeechError('Transcription service is busy.', `groq_${r.status}`);
  }
  const data = await r.json();
  const segments = (data.segments || []).map((s) => ({
    start: Math.round((s.start || 0) * 10) / 10,
    end: Math.round((s.end || 0) * 10) / 10,
    text: clean(s.text),
    confidence: typeof s.avg_logprob === 'number' ? Math.round(Math.exp(s.avg_logprob) * 100) / 100 : null,
  })).filter((s) => s.text);
  return { text: clean(data.text), duration: data.duration || null, segments };
}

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

/** Runs the coaching model over a transcript and returns the cleaned analysis. */
export async function analyzeSpeech({ transcript, context = 'casual', segments = [], source = 'voice', lang = 'en', target = 'en', variety = 'msa' }) {
  const explain = ['ar', 'fr', 'es'].includes(lang) ? lang : 'en';
  const prompt = target === 'ar'
    ? arabicAnalysisPrompt({ transcript, context, segments, source, lang: explain, variety })
    : target === 'fr' || target === 'es'
      ? romanceAnalysisPrompt({ transcript, context, segments, source, lang: explain, target })
      : analysisPrompt({ transcript, context, segments, source, lang: explain });
  // Grammar in a language the learner is still building needs more careful thinking; it costs a few seconds.
  const careful = target === 'ar' ? process.env.AR_EFFORT || 'medium' : target === 'fr' || target === 'es' ? process.env.FR_EFFORT || 'medium' : null;
  const { json, provider, model } = await chatJSON(prompt, careful ? { effort: careful, maxTokens: 2400 } : undefined);
  const result = normalize(json);
  // Extra help for learners: what the better version means, and for Arabic how it sounds in Latin letters.
  if (target === 'ar') result.romanized = clean(json.romanized);
  if (target !== 'en') result.meaning = clean(json.meaning);

  // Pronunciation tips are only kept for words the speech model actually struggled with,
  // so we never invent problems the learner did not have.
  // Letters of any script, without Arabic vowel marks, so Arabic words compare too.
  const norm = (t) => String(t || '').toLowerCase().replace(/[\u064B-\u065F\u0670]/g, '').replace(/[^\p{L}' ]/gu, ' ');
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
  return { ...result, engine: { provider, model } };
}

const FILLERS = [
  ['um', /\b(?:um+|erm+)\b/gi],
  ['uh', /\buh+\b/gi],
  ['like', /(?:\blike,|, like\b)/gi],
  ['you know', /\byou know\b/gi],
  ['I mean', /\bI mean\b/gi],
  ['basically', /\bbasically\b/gi],
  ['literally', /\bliterally\b/gi],
  ['actually', /\bactually\b/gi],
];

/** Counts common filler words, most frequent first. */
export function countFillers(text) {
  return FILLERS.map(([word, re]) => ({ word, count: (String(text).match(re) || []).length }))
    .filter((f) => f.count > 0)
    .sort((a, b) => b.count - a.count);
}

/**
 * Turns text into spoken audio (WAV) with Orpheus on Groq.
 * Used to send learners a voice note of the natural version so they can hear it.
 */
const ARABIC_TEXT = /[\u0600-\u06FF]/;
const AR_MODEL = process.env.GROQ_TTS_MODEL_AR || 'canopylabs/orpheus-arabic-saudi';
// Tried in order until one is accepted; the first that works is remembered.
let arVoices = (process.env.GROQ_TTS_VOICE_AR || 'noura,lulwa,aisha,fahad,sultan,abdullah').split(',').map((v) => v.trim()).filter(Boolean);

async function ttsRequest(model, voice, text) {
  return fetchWithTimeout('https://api.groq.com/openai/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('GROQ_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, voice, input: text, response_format: 'wav' }),
  }, 30000);
}

/** English goes to the English voice, Arabic to the Arabic one. */
export async function synthesizeSpeech(text, voice) {
  if (!env('GROQ_API_KEY')) throw new SpeechError('Speech is not configured', 'no_key');
  if (ARABIC_TEXT.test(text)) {
    for (const v of arVoices) {
      const r = await ttsRequest(AR_MODEL, v, text);
      if (r.ok) {
        arVoices = [v, ...arVoices.filter((x) => x !== v)];
        return fixWavHeader(Buffer.from(await r.arrayBuffer()));
      }
      const body = (await r.text()).slice(0, 300);
      console.error('tts ar failed', r.status, v, body);
      // Only a rejected voice name is worth another try; anything else will fail the same way.
      if (!(r.status === 400 && /voice/i.test(body) && !/terms/i.test(body))) throw new SpeechError('Speech service is busy.', `groq_tts_${r.status}`);
    }
    throw new SpeechError('Speech service is busy.', 'groq_tts_voice');
  }
  const r = await ttsRequest(process.env.GROQ_TTS_MODEL || 'canopylabs/orpheus-v1-english', voice || process.env.GROQ_TTS_VOICE || 'diana', text);
  if (!r.ok) {
    console.error('tts failed', r.status, (await r.text()).slice(0, 300));
    throw new SpeechError('Speech service is busy.', `groq_tts_${r.status}`);
  }
  return fixWavHeader(Buffer.from(await r.arrayBuffer()));
}

/**
 * Groq streams WAV with "unknown length" (0xFFFFFFFF) in the header.
 * Some players, including iPhones and iMessage voice memos, want real sizes, so write them in.
 */
export function fixWavHeader(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return buf;
  const out = Buffer.from(buf);
  out.writeUInt32LE(out.length - 8, 4);
  let pos = 12;
  while (pos + 8 <= out.length) {
    const id = out.toString('ascii', pos, pos + 4);
    if (id === 'data') {
      out.writeUInt32LE(out.length - (pos + 8), pos + 4);
      break;
    }
    const size = out.readUInt32LE(pos + 4);
    if (size === 0xffffffff) break;
    pos += 8 + size + (size % 2);
  }
  return out;
}

/** Picks whole sentences that fit within max characters, so the voice note never stops mid-sentence. */
export function speakable(text, max = 240) {
  const t = String(text || '').trim();
  if (t.length <= max) return t;
  const sentences = t.match(/[^.!?\u061F]+[.!?\u061F]+["')\]]*\s*/g) || [t];
  let out = '';
  for (const s of sentences) {
    if ((out + s).trim().length > max) break;
    out += s;
  }
  return out.trim() || t.slice(0, max).replace(/\s+\S*$/, '');
}
