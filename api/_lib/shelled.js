// Shelled AI. Three parts:
// 1. Voice: Shelled's Voice Studio (a remote MCP server) reads text aloud in every language Lango
//    teaches. It needs no key. We speak MCP over plain HTTP: initialize once, then call tools.
// 2. Text: Shelled LLM (another remote MCP server) runs the practice planning agent (see plan.js).
// 3. Models: when SHELLED_API_KEY is set, llm.js sends coaching to Shelled first (see there).
import { env, fetchWithTimeout } from './util.js';

const VOICE_URL = process.env.SHELLED_VOICE_URL || 'https://app.shelled.ai/api/voice-studio/mcp';
// "Alice", a clear, friendly educator voice that speaks all five languages.
const VOICE_ID = process.env.SHELLED_VOICE_ID || 'Xb7hH8MSUJpSbSDYk0k2';
const LANGS = new Set(['en', 'ar', 'fr', 'es', 'de']);
// Voices for the live coaches the learner can pick in the Talk tab.
export const COACH_VOICES = {
  maya: VOICE_ID,
  leo: 'iP95p4xoKVk53GoZ742B', // Chris
  sara: 'XrExE9yKIg1WjnnlVkGX', // Matilda
  omar: 'UgBBYS2sOqTuMpoF3BR0', // Mark
  // Santa Lango, the onboarding character: "Claus - Cheerful, Festive and Friendly", a Santa voice from the
  // ElevenLabs voice library. Set SHELLED_SANTA_VOICE to use another voice id.
  santa: process.env.SHELLED_SANTA_VOICE || 'Gqe8GJJLg3haJkTwYj2L',
};

// One MCP connection per Shelled server, kept while this server instance lives.
function mcp(url, auth) {
  let session = null; // MCP session id
  let nextId = 1;

  async function rpc(method, params, { notify = false, ms = 20000 } = {}) {
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    if (session) headers['mcp-session-id'] = session;
    const key = auth();
    if (key) headers.authorization = `Bearer ${key}`;
    const r = await fetchWithTimeout(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(notify ? {} : { id: nextId++ }) }),
    }, ms);
    session = r.headers.get('mcp-session-id') || session;
    const text = await r.text();
    if (!r.ok) throw Object.assign(new Error(`shelled ${r.status}`), { status: r.status, body: text.slice(0, 200) });
    if (notify || !text) return null;
    // Replies come either as JSON or as server-sent events ("data: {...}" lines).
    const line = text.trim().startsWith('{') ? text : (text.match(/^data: (.*)$/m) || [])[1];
    const msg = line ? JSON.parse(line) : null;
    if (msg?.error) throw new Error(`shelled rpc: ${msg.error.message || 'error'}`);
    return msg?.result;
  }

  async function connect() {
    session = null;
    await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'lango-ai', version: '1.0.0' } });
    await rpc('notifications/initialized', {}, { notify: true });
  }

  return async function callTool(name, args, ms) {
    if (!session) await connect();
    try {
      return await rpc('tools/call', { name, arguments: args }, { ms });
    } catch (e) {
      // An expired session gets a fresh one, once.
      if (e.status === 400 || e.status === 404) {
        await connect();
        return rpc('tools/call', { name, arguments: args }, { ms });
      }
      throw e;
    }
  };
}

const voiceTool = mcp(VOICE_URL, () => env('SHELLED_API_KEY'));
// Shelled LLM: text workers on Shelled credits. With SHELLED_LLM_KEY (a key from
// app.shelled.ai/llm/connect) it uses that account; without one it uses Shelled's guest access,
// which runs GLM Flash with up to 4,000 characters in and 512 tokens out per call.
const LLM_URL = process.env.SHELLED_LLM_URL || 'https://app.shelled.ai/llm/mcp';
const llmTool = mcp(LLM_URL, () => env('SHELLED_LLM_KEY'));

/** One answer from a Shelled LLM worker. Returns { text, model, ms }. */
export async function shelledText(prompt, { maxTokens = 500, ms = 25000 } = {}) {
  const started = Date.now();
  try {
    return await textOnce(prompt, maxTokens, ms);
  } catch (e) {
    // "Worker unavailable. Retry only this task." is worth one more try; a used-up trial is not.
    // The second try only gets the time that is left, so a step never takes more than `ms`.
    const left = ms - (Date.now() - started);
    if (!/unavailable/i.test(e.message) || left < 3000) throw e;
    return textOnce(prompt, maxTokens, left);
  }
}

async function textOnce(prompt, maxTokens, ms) {
  const started = Date.now();
  const result = await llmTool('shelled_llm', { prompt: String(prompt).slice(0, 3900), max_tokens: maxTokens }, ms);
  if (result?.isError) throw new Error(`shelled llm: ${(result.content?.[0]?.text || 'error').slice(0, 200)}`);
  const raw = (result?.content || []).find((c) => c.type === 'text')?.text || '';
  let data = null;
  try { data = JSON.parse(raw); } catch {}
  const first = data?.results?.[0];
  if (first?.error) throw new Error(`shelled llm: ${String(first.error).slice(0, 200)}`);
  const text = first ? first.content : raw;
  if (!text) throw new Error('shelled llm: empty answer');
  return { text, model: first?.model || data?.worker || 'shelled', ms: Date.now() - started };
}

// Santa is performed, not just read: the expressive model (eleven_v3) with a direction for the moment,
// and a real laugh where his line says "Ho! Ho!". Other voices use the fast model.
// Every line of the call uses the expressive model now (mood "talk"): the fast model sounded flat and read out.
// It takes about 2.5 s for a line instead of 1.4 s (measured 24 December 2026); lines that are known ahead are
// fetched while he speaks, and a line in the call waits at most 6 s for it before the fast model takes over.
// Mood "reply" (sent by app versions before this change) still means the fast model.
const SANTA_MODEL = process.env.SHELLED_SANTA_MODEL === 'eleven_flash_v2_5' ? 'eleven_flash_v2_5' : 'eleven_v3';
const SANTA_MOODS = {
  welcome: 'excited, booming, jolly old Santa Claus greeting a friend',
  // His last words, called from the sleigh as it takes off.
  // (The expressive model refuses a long direction: keep it about as short as the others.)
  finale: 'overjoyed, booming, jolly old Santa Claus calling goodbye',
  talk: 'warm, relaxed, natural old Santa chatting with a friend',
  farewell: 'warm, heartfelt, jolly old Santa Claus saying goodbye',
};
export const santaVoice = () => ({ provider: 'ElevenLabs via Shelled Voice Studio', voiceId: COACH_VOICES.santa, model: SANTA_MODEL });
/** "Ho! Ho! Hooo!" becomes a laugh the voice model performs. Only for the expressive model. */
export const withLaugh = (text) => String(text).replace(/\bho[!,.]?\s+ho[!,.]?(\s+ho+[!,.]?)?/i, (m) => `[laughs heartily] ${m}`);

/** Reads text aloud with the Shelled voice. Returns { audio: Buffer, mimeType, model, voiceId }. */
export async function shelledSpeech(text, language = 'en', coach, mood) {
  const voiceId = COACH_VOICES[coach] || VOICE_ID;
  const lang = LANGS.has(language) ? language : 'en';
  const render = async (model, line, ms = 25000) => {
    const result = await voiceTool('render_speech', { lines: [line], model, language_code: lang }, ms);
    const clip = (result?.content || []).find((c) => c.type === 'audio' && c.data);
    if (!clip || result.isError) throw new Error('shelled: no audio');
    return { audio: Buffer.from(clip.data, 'base64'), mimeType: clip.mimeType || 'audio/mpeg', model, voiceId };
  };
  if (coach === 'santa' && SANTA_MODEL === 'eleven_v3' && mood !== 'reply') {
    try {
      return await render('eleven_v3', { voice_id: voiceId, text: withLaugh(text), direction: SANTA_MOODS[mood] || SANTA_MOODS.talk }, mood === 'talk' ? 6000 : 9000);
    } catch (e) {
      // The expressive model can be busy. It usually answers in 3 to 5 s (measured 22 December 2026); after
      // 9 s the same Santa voice on the fast model (about 1.5 to 2 s) is better than a long silence.
      console.error('santa expressive voice failed', e?.status || '', e?.message);
    }
  }
  return render('eleven_flash_v2_5', { voice_id: voiceId, text }, coach === 'santa' ? 14000 : 25000);
}
