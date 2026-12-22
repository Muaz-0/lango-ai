// Reads a corrected sentence aloud so learners can hear how to say it.
// The Shelled AI voice speaks every language Lango teaches; Groq's voices back it up for
// English and Arabic. The app falls back to the device's own voice for the rest.
import { cors, readBody, sendBad, send, clean, trace } from './_lib/util.js';
import { synthesizeSpeech, speakable } from './_lib/speech.js';
import { santaVoice, shelledSpeech } from './_lib/shelled.js';
import { overLimit } from './_lib/rateLimit.js';

const LANGS = ['en', 'ar', 'fr', 'es', 'de'];
const SAMPLE = { en: 'Hello', ar: 'مرحبا', fr: 'Bonjour', es: 'Hola', de: 'Hallo' };
const ARABIC = /[\u0600-\u06FF]/;
// Whether a language can be read aloud right now, kept for 10 minutes.
const checks = new Map();

async function speech(text, language, coach, mood) {
  try {
    return { ...(await shelledSpeech(text, language, coach, mood)), voice: 'shelled' };
  } catch (e) {
    console.error('shelled voice failed', e?.status || '', e?.message);
  }
  if (language === 'en' || language === 'ar') {
    return { audio: await synthesizeSpeech(text), mimeType: 'audio/wav', voice: 'groq' };
  }
  throw Object.assign(new Error('no voice'), { code: 'no_voice' });
}

async function voiceWorks(language) {
  const hit = checks.get(language);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.ok;
  let ok = false;
  try { ok = (await speech(SAMPLE[language], language)).audio.length > 1000; } catch {}
  checks.set(language, { at: Date.now(), ok });
  return ok;
}

export default async function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  if (req.method === 'OPTIONS') return send(res, 200, {});
  trace(req, res, 'speak');
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  if (await overLimit(req, res, 'speak')) return;
  try {
    const { text, check, language, coach, mood, about } = await readBody(req);
    // Which voice Santa really uses (provider, voice id, model). No audio is made for this.
    if (about === 'santa') return send(res, 200, santaVoice());
    // The app no longer asks this; app builds already installed on phones still may, so it stays.
    if (check) return send(res, 200, { ok: LANGS.includes(check) && (await voiceWorks(check)) });
    const say = speakable(clean(String(text || '')), 300);
    if (!say) return send(res, 400, { error: 'Nothing to read aloud.' });
    // Older app versions send no language; Arabic script still tells us.
    const lang = LANGS.includes(language) ? language : ARABIC.test(say) ? 'ar' : 'en';
    const out = await speech(say, lang, typeof coach === 'string' ? coach : undefined, typeof mood === 'string' ? mood : undefined);
    return send(res, 200, { audio: out.audio.toString('base64'), mimeType: out.mimeType, voice: out.voice, model: out.model || null, voiceId: out.voiceId || null, text: say });
  } catch (e) {
    if (sendBad(res, e)) return;
    console.error('speak failed', e?.code || e?.message);
    return send(res, 502, { error: 'The voice is busy. Please try again.', code: e?.code || 'unknown' });
  }
}
