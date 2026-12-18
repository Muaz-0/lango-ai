// Shelled AI. Two parts:
// 1. Voice: Shelled's Voice Studio (a remote MCP server) reads text aloud in every language Lango
//    teaches. It needs no key. We speak MCP over plain HTTP: initialize once, then call tools.
// 2. Models: when SHELLED_API_KEY is set, llm.js sends coaching to Shelled first (see there).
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
};

let session = null; // MCP session id, kept while this server instance lives
let nextId = 1;

async function rpc(method, params, { notify = false, ms = 20000 } = {}) {
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  if (session) headers['mcp-session-id'] = session;
  if (env('SHELLED_API_KEY')) headers.authorization = `Bearer ${env('SHELLED_API_KEY')}`;
  const r = await fetchWithTimeout(VOICE_URL, {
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

async function callTool(name, args, ms) {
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
}

/** Reads text aloud with the Shelled voice. Returns { audio: Buffer, mimeType }. */
export async function shelledSpeech(text, language = 'en', coach) {
  const result = await callTool('render_speech', {
    lines: [{ voice_id: COACH_VOICES[coach] || VOICE_ID, text }],
    model: 'eleven_flash_v2_5',
    language_code: LANGS.has(language) ? language : 'en',
  }, 25000);
  const clip = (result?.content || []).find((c) => c.type === 'audio' && c.data);
  if (!clip || result.isError) throw new Error('shelled: no audio');
  return { audio: Buffer.from(clip.data, 'base64'), mimeType: clip.mimeType || 'audio/mpeg' };
}
