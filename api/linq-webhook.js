// Lango over iMessage and SMS, powered by Linq.
// Send the Lango number a voice note and get your spoken English scored and corrected.
// Text it a sentence and get a quick correction. No app, no signup.
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { cors, send, clean, env, fetchWithTimeout } from './_lib/util.js';
import { chatJSON } from './_lib/llm.js';
import { textCoachPrompt } from './_lib/prompts.js';
import { transcribeAudio, analyzeSpeech, countFillers, synthesizeSpeech, speakable } from './_lib/speech.js';

const LINQ = 'https://api.linqapp.com/api/partner/v3';
const APP_URL = process.env.EXPO_PUBLIC_APP_URL || 'https://lango-ai-alpha.vercel.app';
const seen = new Set();

const HELP = `Hi, I am Lango, your English speaking coach.

On iPhone: send me a voice note (15 to 60 seconds) about anything, like your day or your job. I will score your spoken English, show you what to fix, and send back a voice note of how to say it naturally.

Any phone: text me a sentence and I will correct it.

Voice practice on Android: ${APP_URL}`;

const linq = (path, method = 'POST', body) =>
  fetchWithTimeout(`${LINQ}${path}`, {
    method,
    headers: { Authorization: `Bearer ${env('LINQ_API_TOKEN')}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  }, 15000).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));

async function reply(chatId, text) {
  const r = await linq(`/chats/${encodeURIComponent(chatId)}/messages`, 'POST', { message: { parts: [{ type: 'text', value: text }] } });
  if (!r.ok) console.error('linq send failed', r.status, (await r.text()).slice(0, 300));
  return r.ok;
}

/** Uploads audio to Linq and sends it as an iMessage voice memo bubble. */
async function sendVoiceMemo(chatId, wav) {
  const up = await linq('/attachments', 'POST', { filename: 'lango-say-it-like-this.wav', content_type: 'audio/wav', size_bytes: wav.length });
  if (!up.ok) throw new Error(`attachment ${up.status} ${(await up.text()).slice(0, 200)}`);
  const u = await up.json();
  const put = await fetchWithTimeout(u.upload_url, { method: u.http_method || 'PUT', headers: u.required_headers || { 'Content-Type': 'audio/wav' }, body: wav }, 20000);
  if (!put.ok) throw new Error(`upload ${put.status}`);
  const r = await linq(`/chats/${encodeURIComponent(chatId)}/voicememo`, 'POST', { attachment_id: u.attachment_id });
  if (!r.ok) throw new Error(`voicememo ${r.status} ${(await r.text()).slice(0, 200)}`);
}

async function rawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (typeof req.body === 'string') return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (chunks.length) return Buffer.concat(chunks).toString('utf8');
  return req.body && typeof req.body === 'object' ? JSON.stringify(req.body) : '';
}

/** Standard Webhooks signature check (webhook-id, webhook-timestamp, webhook-signature). */
function verify(raw, headers, secret) {
  const id = headers['webhook-id'];
  const ts = headers['webhook-timestamp'];
  const sig = headers['webhook-signature'];
  if (!id || !ts || !sig) return 'missing_headers';
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return 'stale';
  const key = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
  const expected = crypto.createHmac('sha256', key).update(`${id}.${ts}.${raw}`).digest();
  const ok = String(sig).split(' ').some((s) => {
    if (!s.startsWith('v1,')) return false;
    const got = Buffer.from(s.slice(3), 'base64');
    return got.length === expected.length && crypto.timingSafeEqual(got, expected);
  });
  return ok ? 'ok' : 'mismatch';
}

function voiceReport(a, transcript) {
  const lines = [];
  lines.push(`Your score: ${a.overall}/10${a.level ? ` (level ${a.level})` : ''}`);
  if (a.summary) lines.push(a.summary);

  const fixes = a.grammar.slice(0, 3);
  if (fixes.length) {
    lines.push('');
    lines.push(fixes.length === 1 ? 'One thing to fix:' : 'Things to fix:');
    fixes.forEach((g, i) => lines.push(`${i + 1}. Say "${g.fix}"${g.quote ? ` instead of "${g.quote}"` : ''}`));
  } else {
    lines.push('');
    lines.push('No grammar mistakes. Nice work.');
  }

  const fillers = countFillers(transcript).slice(0, 3);
  if (fillers.length) {
    lines.push('');
    lines.push(`Filler words: ${fillers.map((f) => `${f.word} (${f.count})`).join(', ')}. A short pause sounds more confident.`);
  }

  if (a.improved) {
    lines.push('');
    lines.push('A more natural way to say it (listen to the voice note below):');
    lines.push(`"${a.improved.length > 420 ? `${a.improved.slice(0, 417).replace(/\s+\S*$/, '')}..."` : `${a.improved}"`}`);
  }
  if (a.nextStep) {
    lines.push('');
    lines.push(`Next time: ${a.nextStep}`);
  }
  return lines.join('\n');
}

async function coachVoice(media) {
  if (media.size_bytes && media.size_bytes > 20 * 1024 * 1024) return 'That voice note is too long for me. Try one under 3 minutes.';
  const r = await fetchWithTimeout(media.url, {}, 20000);
  if (!r.ok) throw new Error(`download ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  // The text coach is for English, so transcribe as English whatever the voice note sounds like.
  const stt = await transcribeAudio(buf, media.mime_type || 'audio/m4a', media.filename, 'en', { force: true });
  const words = stt.text.split(/\s+/).filter(Boolean).length;
  if (words < 4) return 'I could not hear much in that one. Send a voice note of 15 to 60 seconds and talk like you normally would.';
  const a = await analyzeSpeech({ transcript: stt.text, context: 'casual', segments: stt.segments, source: 'voice' });
  return { text: voiceReport(a, stt.text), speak: speakable(a.improved) };
}

async function coachText(text) {
  if (/^(hi|hello|hey|help|start|menu|\?)\W*$/i.test(text)) return HELP;
  const { json } = await chatJSON(textCoachPrompt(text), { maxTokens: 300, temperature: 0.4 });
  return clean(json.reply) || HELP;
}

async function handle(evt) {
  const d = evt.data || {};
  if (d.direction && d.direction !== 'inbound') return;
  if (d.sender_handle?.is_me) return;
  const chatId = d.chat?.id || d.chat_id;
  if (!chatId) return;
  const parts = d.parts || d.message?.parts || [];
  const text = parts.filter((p) => p.type === 'text').map((p) => p.value).join(' ').trim();
  const media = parts.filter((p) => p.type === 'media');
  const audio = media.find((p) => /^audio\//.test(p.mime_type || '') || /\.(m4a|caf|mp3|wav|aac|ogg|amr)$/i.test(p.filename || ''));
  if (!text && !media.length) return;

  const c = encodeURIComponent(chatId);
  await Promise.all([linq(`/chats/${c}/read`), linq(`/chats/${c}/typing`)]);

  let answer;
  let speak = '';
  try {
    if (audio) {
      const v = await coachVoice(audio);
      if (typeof v === 'string') answer = v;
      else ({ text: answer, speak } = v);
    } else if (text) answer = await coachText(text);
    else answer = 'I can coach voice notes and text messages. Send me a voice note about your day and I will score your English.';
  } catch (e) {
    console.error('coach failed', e?.code || e?.message);
    answer = 'Sorry, I could not check that one right now. Please send it again in a minute.';
  }
  // Make the spoken version first, so the text only promises a voice note when there is one.
  const wav = speak ? await synthesizeSpeech(speak).catch((e) => { console.error('tts', e?.code || e?.message); return null; }) : null;
  if (!wav) answer = answer.replace(' (listen to the voice note below):', ':');
  await reply(chatId, answer.slice(0, 1800));
  if (wav) {
    await linq(`/chats/${encodeURIComponent(chatId)}/typing`);
    await sendVoiceMemo(chatId, wav).catch((e) => console.error('voice memo failed', e?.message));
  }
}

export default async function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  if (req.method !== 'POST') return send(res, 200, { ok: true, service: 'lango-text-coach' });
  if (!env('LINQ_API_TOKEN')) return send(res, 503, { error: 'Linq is not configured' });

  let evt;
  try {
    const raw = await rawBody(req);
    const secret = env('LINQ_WEBHOOK_SECRET');
    if (secret) {
      const why = verify(raw, req.headers, secret);
      if (why !== 'ok') return send(res, 401, { error: 'bad signature', why });
    }
    evt = JSON.parse(raw || '{}');
  } catch {
    return send(res, 400, { error: 'bad request' });
  }

  if (evt.event_type !== 'message.received') return send(res, 200, { ignored: true });
  const id = evt.event_id || req.headers['webhook-id'];
  if (id) {
    if (seen.has(id)) return send(res, 200, { duplicate: true });
    seen.add(id);
    if (seen.size > 500) seen.clear();
  }

  // Linq expects an answer within 10 seconds, and a voice note can take longer to coach,
  // so acknowledge right away and finish the work in the background.
  waitUntil(handle(evt).catch((e) => console.error('linq handle failed', e)));
  return send(res, 200, { ok: true });
}
