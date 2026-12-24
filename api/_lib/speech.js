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

// Whisper copies the style of its prompt. These show hesitations and learner mistakes, so it keeps
// "um" and "I buyed" as said instead of quietly fixing them, which would leave nothing to coach.
const PRIMERS = {
  en: 'Umm, so yesterday I go to the shop and, uh, I buyed two apple. You know, me and him was there. Hmm, mhm.',
  ar: 'اممم، يعني، أنا ذهبت إلى السوق أمس واشتريت كثير فواكه، آآ... طيب، الجو كانت جميلة.',
  fr: "Euh, bon, hier je suis allé au magasin et j'ai acheté des pomme, ben, tu vois, j'ai allé avec mon ami, genre, euh.",
  es: 'Eh, bueno, ayer yo voy a la tienda y compré dos manzana, o sea, soy 25 años, ¿sabes?, ehh.',
  de: 'Äh, also, gestern ich bin in den Laden gegangen mit meine Freund, ähm, und ich habe zwei Apfel gekauft, weißt du.',
};

const tokens = (t) => String(t || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s']/gu, ' ').split(/\s+/).filter(Boolean);

/**
 * Whisper sometimes copies its prompt into the transcript, mostly on short or quiet clips, so the
 * learner would be "corrected" for words they never said. Six or more primer words in a row is
 * an echo: nobody says that by chance.
 */
export function echoesPrimer(text, language = 'en') {
  const said = tokens(text);
  const primer = tokens(PRIMERS[language] || PRIMERS.en);
  let best = 0;
  for (let i = 0; i < said.length; i++) {
    for (let j = 0; j < primer.length; j++) {
      let k = 0;
      while (i + k < said.length && j + k < primer.length && said[i + k] === primer[j + k]) k++;
      if (k > best) best = k;
    }
  }
  return best >= 6;
}

/*
 * Phrases Whisper writes when it hears silence or noise: they come from the video subtitles it learned from
 * ("Subtitles by the Amara.org community", "Thanks for watching"). A stretch that is only such a phrase was
 * never said, so it is dropped (Santa answered one of them on 24 December 2026). Only a whole stretch is
 * dropped, never words inside real speech.
 */
const INVENTED = [
  /^(subtitles?|captions?|transcription|translation)s? (by|from|provided by) (the )?(amara\.?org|.{0,40}community)/,
  /amara\.?org/,
  /^(thanks?|thank you)( so much| very much)? for (watching|listening|viewing)( and .{0,30})?$/,
  /^(please )?(like (and|&) )?subscribe( to (my|our|the) channel)?( and .{0,30})?$/,
  /^(sous-titres|sous-titrage) (réalisés? )?(par|de) /,
  /^untertitel (im auftrag des|von|der amara)/,
  /^subt[ií]tulos (realizados )?(por|de) (la comunidad de )?amara/,
  /^(ترجمة|الترجمة|سبتايتل)\s*:?\s*(نانسي قنقر|.*amara)/,
  /^اشتركوا? في القناة/,
];
const plain = (t) => String(t || '').toLowerCase().normalize('NFC').replace(/[\s.!?,،…"“”'’-]+$/u, '').replace(/^[\s"“'’-]+/u, '').replace(/\s+/g, ' ');
/** True when a stretch of transcript is only a phrase Whisper invents on silence or noise. */
export function inventedOnSilence(text) {
  const t = plain(text);
  return !!t && t.length <= 90 && INVENTED.some((re) => re.test(t));
}

// Whisper names the language it heard; these are the ones Lango coaches.
const LANG_CODES = { english: 'en', arabic: 'ar', french: 'fr', spanish: 'es', german: 'de' };
// The large model hears accents and quiet laptop mics better. Each model has its own free daily
// allowance on Groq, so turbo takes over when the large one is busy or used up.
const STT_MODELS = [...new Set([process.env.GROQ_STT_MODEL || 'whisper-large-v3', 'whisper-large-v3-turbo'])];

/**
 * Sends audio to Whisper on Groq and returns { text, duration, segments, detected }.
 * Whisper is not told the language, only primed with it, so it names the language actually spoken
 * ("detected"). Told to expect French, it would instead translate English speech into French.
 * force: transcribe in `language` even if another one is spoken (the learner chose to keep it).
 */
export async function transcribeAudio(buf, mimeType = 'audio/m4a', filename, language = 'en', { force = false } = {}) {
  const lang = PRIMERS[language] ? language : 'en';
  if (!env('GROQ_API_KEY')) throw new SpeechError('Transcription is not configured', 'no_key');
  const type = String(mimeType).split(';')[0].trim();
  const started = Date.now();
  // Vercel ends the request at 60 seconds, so later tries get only the time that is left.
  const left = () => 55000 - (Date.now() - started);
  const call = (model, primed) => {
    const form = new FormData();
    form.append('file', new Blob([buf], { type }), filename || `speech.${EXT[type] || 'm4a'}`);
    form.append('model', model);
    form.append('response_format', 'verbose_json');
    // Word times let the app play back the exact moment a mistake was said.
    form.append('timestamp_granularities[]', 'word');
    form.append('timestamp_granularities[]', 'segment');
    form.append('temperature', '0');
    if (primed) form.append('prompt', PRIMERS[lang]);
    if (force) form.append('language', lang);
    return fetchWithTimeout('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('GROQ_API_KEY')}` },
      body: form,
    }, Math.max(1000, Math.min(50000, left())));
  };
  let data;
  let last;
  for (const model of STT_MODELS) {
    if (left() < 5000) break;
    const r = await call(model, true).catch((e) => {
      last = new SpeechError('Transcription service is busy.', e?.name === 'AbortError' ? 'groq_timeout' : 'groq_network');
      return null;
    });
    if (!r) continue;
    if (r.ok) {
      data = await r.json();
      // The primer leaked into the words: hear it again without one.
      if (echoesPrimer(data.text, lang) && left() > 8000) {
        console.error('transcript echoed the primer, retrying without it');
        const again = await call(model, false).catch(() => null);
        if (again?.ok) data = await again.json();
      }
      break;
    }
    console.error('transcribe failed', model, r.status, (await r.text()).slice(0, 300));
    last = new SpeechError('Transcription service is busy.', `groq_${r.status}`);
  }
  if (!data) throw last || new SpeechError('Transcription service is busy.', 'groq_timeout');
  // Drop stretches that are almost surely silence or noise ("Thanks for watching" and the like).
  const raw = (data.segments || []).filter((s) => clean(s.text));
  // With no segments the whole text is judged; an invented phrase alone is no speech at all.
  if (!raw.length && inventedOnSilence(data.text)) data.text = '';
  const segments = raw
    .filter((s) => !(Number(s.no_speech_prob) > 0.6 && Number(s.avg_logprob) < -1))
    .filter((s) => !inventedOnSilence(s.text))
    .map((s) => ({
      start: Math.round((s.start || 0) * 10) / 10,
      end: Math.round((s.end || 0) * 10) / 10,
      text: clean(s.text),
      confidence: typeof s.avg_logprob === 'number' ? Math.round(Math.exp(s.avg_logprob) * 100) / 100 : null,
    }));
  const text = segments.length < raw.length ? segments.map((s) => s.text).join(' ') : clean(data.text);
  // Only words inside the stretches we kept, so the times match the text the learner sees.
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const inKept = (w) => !segments.length || segments.some((s) => w.start >= s.start - 0.3 && w.end <= s.end + 0.3);
  const words = (Array.isArray(data.words) ? data.words : [])
    .filter((w) => w && typeof w.word === 'string' && w.word.trim() && inKept(w))
    .map((w) => ({ w: w.word.trim(), s: r2(w.start), e: r2(w.end) }));
  const heard = String(data.language || '').toLowerCase();
  const detected = force ? lang : heard ? LANG_CODES[heard] || 'other' : null;
  return { text, duration: data.duration || null, segments, words, detected };
}

const num = (v, d = null) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
const clamp10 = (v) => Math.max(0, Math.min(10, num(v, 7)));
const arr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

// Which habit a correction belongs to (see HABIT_KEYS in prompts.js). Left out when the model gave nothing usable.
const HABITS = new Set(['agreement', 'tense', 'article', 'preposition', 'structure', 'expression', 'clarity', 'other']);
function habit(g) {
  const category = HABITS.has(g?.category) ? g.category : null;
  const rule = clean(g?.rule).slice(0, 60);
  return { ...(category ? { category } : null), ...(rule ? { rule } : null) };
}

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
      .map((g) => ({ quote: clean(g.quote), issue: cap(clean(g.issue)), fix: clean(g.fix), explanation: cap(clean(g.explanation)), time: num(g.time), ...habit(g) }))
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
    rephrase: rephraseList(j.rephrase),
  };
}

const STYLES = new Set(['natural', 'professional', 'shorter', 'vocabulary', 'fluent', 'everyday']);
const flatText = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Other ways to say the learner's sentences: distinct options only, never the sentence itself. */
function rephraseList(list) {
  return arr(list, 4)
    .map((r) => {
      const quote = clean(r?.quote);
      const seen = new Set([flatText(quote)]);
      const options = arr(r?.options, 4)
        .map((o) => ({ style: STYLES.has(o?.style) ? o.style : 'natural', text: clean(o?.text) }))
        .filter((o) => {
          const k = flatText(o.text);
          if (!k || seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      return { quote, options };
    })
    .filter((r) => r.quote && r.options.length >= 2);
}

/**
 * The stretch of the transcript that best matches a quote that is off by a word or a typo,
 * so the learner always sees what they really said.
 */
function exactWords(transcript, want, norm) {
  const words = [...String(transcript).matchAll(/[\p{L}\p{M}'0-9]+/gu)];
  const n = want.length;
  if (!n || words.length < n) return null;
  let best = null;
  let bestHits = 0;
  for (let i = 0; i + n <= words.length; i++) {
    let hits = 0;
    for (let k = 0; k < n; k++) if (norm(words[i + k][0]).trim() === want[k]) hits++;
    if (hits > bestHits) { bestHits = hits; best = i; }
  }
  if (best === null || bestHits < n * 0.7) return null;
  const end = words[best + n - 1];
  return transcript.slice(words[best].index, end.index + end[0].length);
}

/** Runs the coaching model over a transcript and returns the cleaned analysis. */
const FORMAL_CONTEXTS = new Set(['professional', 'academic', 'presentation']);
/** Reduced and regional forms that are normal spoken English, with the formal wording each one stands for. */
const INFORMAL_EN = {
  gonna: ['going to'], wanna: ['want to'], gotta: ['got to', 'have to', 'have got to', 'need to'], kinda: ['kind of'], sorta: ['sort of'],
  lemme: ['let me'], gimme: ['give me'], dunno: ["don't know", 'do not know'], outta: ['out of'], lotta: ['lot of'], hafta: ['have to'], tryna: ['trying to'],
  "ain't": ["isn't", "aren't", 'am not', 'is not', 'are not', "haven't", "hasn't", 'have not', 'has not'],
  "y'all": ['you all', 'you'], yall: ['you all', 'you'], cuz: ['because'], coz: ['because'], "'cause": ['because'], cause: ['because'],
  yeah: ['yes'], yep: ['yes'], nope: ['no'], ya: ['you'], "'em": ['them'], em: ['them'],
};
/** Short forms and the word each ending stands for: "I'm" is "I am". Writing one out is never a correction. */
const SHORT_EN = [["'m", ['am']], ["'re", ['are']], ["'s", ['is', 'has']], ["'ve", ['have']], ["'ll", ['will']], ["'d", ['would', 'had']], ["n't", ['not']]];

/**
 * True when a suggested change only turns informal or regional English into its formal twin, word for word:
 * "gonna" to "going to", "ain't got" to "don't have", "playin'" to "playing", "me and my friends" to
 * "my friends and I". Anything else in the change means it may be a real mistake, and it is kept:
 * "I wanna to go", "she gonna went home", "me and my friend was" are all left for the learner to see.
 * `wordChoice`: the pair is a better-word tip (a word or two), not a corrected sentence.
 */
export function onlyMoreFormal(quote, fix, wordChoice = false) {
  const tok = (t) => String(t || '').toLowerCase().replace(/[\u2019\u2018`]/g, "'").replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(Boolean);
  const q = tok(quote);
  const f = tok(fix);
  if (!q.length || !f.length) return false;
  // Words the fix added, and words it took away.
  const added = f.slice();
  const removed = q.filter((w) => { const i = added.indexOf(w); if (i < 0) return true; added.splice(i, 1); return false; });
  if (!removed.length) return false;
  // "me and my friends" as a subject, moved to "my friends and I", with nothing else changed.
  if (/\bme and\b/.test(q.join(' ')) && /\band i\b/.test(f.join(' ')) && removed.every((w) => w === 'me') && added.every((w) => w === 'i')) return true;
  const rest = added.slice();
  const take = (ws) => { const copy = rest.slice(); for (const w of ws) { const i = copy.indexOf(w); if (i < 0) return false; copy.splice(i, 1); } rest.length = 0; rest.push(...copy); return true; };
  const aint = removed.includes("ain't");
  const twin = (w) => {
    // A dropped g: "playin'" or "playing" written as "playin". Short real words ("thin", "sin") are not touched.
    if ((/in'$/.test(w) || (/in$/.test(w) && (w.length >= 5 || w === 'goin' || w === 'doin'))) && take([`${w.replace(/'$/, '')}g`])) return true;
    // "ain't got" is "don't have": only together, because "ain't" for "didn't" on its own may be a real slip.
    if (w === 'got' && aint && (take(['have']) || take(['has']))) return true;
    // (As a word choice tip there is no sentence around it, so "ain't" to "didn't" is just the formal twin.)
    if (w === "ain't" && (removed.includes('got') || wordChoice) && ["don't", "doesn't", "didn't"].some((e) => take([e]))) return true;
    if ((INFORMAL_EN[w] || []).some((e) => take(e.split(' ')))) return true;
    for (const [end, full] of SHORT_EN) {
      const base = w.endsWith(end) && w.length > end.length ? w.slice(0, -end.length) : '';
      if (base && full.some((x) => take([base, x]))) return true;
    }
    return false;
  };
  // Every removed word is an informal form, and what was added is exactly its formal wording.
  return removed.every(twin) && !rest.length;
}

export async function analyzeSpeech({ transcript, context = 'casual', segments = [], source = 'voice', lang = 'en', target = 'en', variety = 'msa' }) {
  const explain = ['ar', 'fr', 'es', 'de'].includes(lang) ? lang : 'en';
  const foreign = ['fr', 'es', 'de'].includes(target);
  const prompt = target === 'ar'
    ? arabicAnalysisPrompt({ transcript, context, segments, source, lang: explain, variety })
    : foreign
      ? romanceAnalysisPrompt({ transcript, context, segments, source, lang: explain, target })
      : analysisPrompt({ transcript, context, segments, source, lang: explain });
  // Grammar in a language the learner is still building needs more careful thinking; it costs a few seconds.
  const careful = target === 'ar' ? process.env.AR_EFFORT || 'medium' : foreign ? process.env.FR_EFFORT || 'medium' : null;
  // Room for the alternative sentences on top of the corrections.
  const { json, provider, model } = await chatJSON(prompt, careful ? { effort: careful, maxTokens: 3200 } : { maxTokens: 2800 });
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
  const flat = (t) => norm(t).replace(/\s+/g, ' ').trim();
  const said = ` ${flat(transcript)} `;
  const saidWords = new Set(said.split(' ').filter(Boolean));
  // Corrections must quote what the person actually said. Grammar quotes may differ by a word,
  // a better-word tip must match exactly, and it must not just repeat a grammar fix.
  result.grammar = result.grammar.filter((g) => {
    const w = flat(g.quote).split(' ').filter(Boolean);
    if (!w.length) return true;
    if (w.filter((x) => saidWords.has(x)).length / w.length < 0.7) return false;
    if (!said.includes(` ${w.join(' ')} `)) g.quote = exactWords(transcript, w, norm) || g.quote;
    return true;
  });
  // Informal English is correct English. A "correction" that only makes it formal is not a mistake:
  // it never counts as grammar, and in a casual conversation it is not suggested at all.
  if (target === 'en') {
    result.grammar = result.grammar.filter((g) => !onlyMoreFormal(g.quote, g.fix));
    if (!FORMAL_CONTEXTS.has(context)) result.vocabulary = result.vocabulary.filter((v) => !onlyMoreFormal(v.quote, v.better, true));
  }
  const grammarQuotes = result.grammar.map((g) => flat(g.quote)).filter(Boolean);
  result.vocabulary = result.vocabulary.filter((v) => {
    const q = flat(v.quote);
    if (!q || !said.includes(` ${q} `) || q === flat(v.better) || /^[([]/.test(v.better)) return false;
    return !grammarQuotes.some((g) => q.includes(g));
  });
  // Alternatives must start from a sentence the learner really said.
  result.rephrase = result.rephrase.filter((r) => {
    const w = flat(r.quote).split(' ').filter(Boolean);
    return w.length >= 2 && w.filter((x) => saidWords.has(x)).length / w.length >= 0.7;
  });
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
