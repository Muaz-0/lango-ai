// Voice recognition with PyannoteAI: one voiceprint made from the learner's own enrollment clip, then
// "which of the voices in this recording is the learner" for later recordings.
//
// What is kept where:
// - Lango's servers keep nothing. The voiceprint goes back to the app sealed (AES-256-GCM with a
//   server secret), so the copy on the phone is useless to anyone without this server.
// - PyannoteAI keeps no voiceprint database. It receives the audio for one job at a time.
//
// Requests follow PyannoteAI's own SDK (pyannoteai-sdk 0.4.0): POST /media/input, PUT to the upload
// address it returns, POST /voiceprint or /identify, then GET /jobs/{id} until the job ends.
import crypto from 'node:crypto';
import { env, fetchWithTimeout } from './util.js';

const API = 'https://api.pyannote.ai/v1';
/** The name our one voiceprint carries inside an identify job. Never shown to anyone. */
const LABEL = 'learner';

export class VoiceError extends Error {
  constructor(message, code, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const apiKey = () => env('PYANNOTE_API_KEY') || env('PYANNOTEAI_API_KEY');
// Locally a fixed development secret is fine; on the server one of these must be set.
const secret = () => env('VOICEPRINT_SECRET') || env('AUTH_SECRET') || (process.env.VERCEL ? '' : 'lango-local-dev-secret');
const model = () => env('PYANNOTE_MODEL') || 'precision-2';

/** Voice recognition can run on this server: the PyannoteAI key and a secret to seal voiceprints with. */
export const voiceReady = () => Boolean(apiKey() && secret());

/**
 * How sure PyannoteAI must be (0 to 100) before a voice counts as the learner's. Its own default is 0,
 * which matches anyone, so Lango always sets one. 60 is the middle of the 50 to 70 its documentation
 * suggests; it has not been tuned on Lango recordings yet.
 */
export function matchThreshold() {
  const n = Number(env('VOICE_MATCH_THRESHOLD'));
  return Number.isFinite(n) && n > 0 && n <= 100 ? n : 60;
}

/**
 * How many seconds of one voice PyannoteAI must have heard before its score is trusted. Measured on the live
 * service on 23 December 2026 (AI voices, a small sample): with 7 seconds a different voice scored 90 and the
 * same voice 29, while with 11 to 15 seconds the same voice scored 81 to 90 and a different one 24 to 41.
 * A voice heard for less than this is never called the learner, so nothing is left out on thin evidence.
 */
export function minMatchSec() {
  const n = Number(env('VOICE_MIN_MATCH_SEC'));
  return Number.isFinite(n) && n > 0 ? n : 10;
}

/* ---------------------------------------------------------------- sealing */

const key = (purpose) => crypto.createHash('sha256').update(`${purpose}:${secret()}`).digest();

/** Seals a voiceprint so it can be stored on the phone. Only this server can open it again. */
export function seal(voiceprint) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key('voiceprint'), iv);
  const body = Buffer.concat([c.update(String(voiceprint), 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${body.toString('base64url')}`;
}

/** Opens a sealed voiceprint. Returns null for anything that is not one of ours. */
export function unseal(token) {
  const [v, iv, tag, body] = String(token || '').split('.');
  if (v !== 'v1' || !iv || !tag || !body) return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key('voiceprint'), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8') || null;
  } catch {
    return null;
  }
}

// A job that is still running when the function has to answer: the app asks again with this ticket.
// It is signed, so only jobs this server started can be asked about, and only for 15 minutes.
const TICKET_MS = 15 * 60 * 1000;
const mac = (text) => crypto.createHmac('sha256', key('job')).update(text).digest('base64url');

export function jobTicket(kind, jobId) {
  const body = Buffer.from(JSON.stringify({ k: kind, j: jobId, x: Date.now() + TICKET_MS })).toString('base64url');
  return `${body}.${mac(body)}`;
}

export function readTicket(ticket) {
  const [body, sig] = String(ticket || '').split('.');
  if (!body || !sig) return null;
  const want = mac(body);
  if (want.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  try {
    const { k, j, x } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if ((k !== 'voiceprint' && k !== 'identify') || typeof j !== 'string' || !(x > Date.now())) return null;
    return { kind: k, jobId: j };
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- PyannoteAI */

/** Milliseconds a step may take: its own limit, or what is left until the deadline when that is less. */
const left = (ms, until) => {
  if (!until) return ms;
  const rest = until - Date.now();
  if (rest < 300) throw new VoiceError('voice deadline passed', 'voice_timeout');
  return Math.min(ms, rest);
};

async function call(method, route, body, ms = 15000) {
  let r;
  try {
    r = await fetchWithTimeout(`${API}${route}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : null),
    }, ms);
  } catch (e) {
    throw new VoiceError('voice service unreachable', e?.name === 'AbortError' ? 'voice_timeout' : 'voice_network');
  }
  if (r.status === 401 || r.status === 403) throw new VoiceError('voice key refused', 'voice_key', 503);
  if (r.status === 402) throw new VoiceError('voice plan used up', 'voice_quota', 503);
  if (r.status === 429) throw new VoiceError('voice service busy', 'voice_busy', 503);
  if (!r.ok) throw new VoiceError(`voice service ${r.status}`, `voice_${r.status}`);
  return r.json().catch(() => ({}));
}

/** Puts the audio where PyannoteAI can read it and returns its media:// address. PyannoteAI deletes it by itself. */
async function upload(buf, mimeType, until) {
  const media = `media://lango-${crypto.randomBytes(16).toString('hex')}`;
  const { url } = await call('POST', '/media/input', { url: media }, left(15000, until));
  if (!url) throw new VoiceError('no upload address', 'voice_upload');
  let r;
  try {
    r = await fetchWithTimeout(url, { method: 'PUT', headers: { 'Content-Type': String(mimeType).split(';')[0] || 'application/octet-stream' }, body: buf }, left(20000, until));
  } catch {
    throw new VoiceError('upload failed', 'voice_upload');
  }
  if (!r.ok) throw new VoiceError(`upload ${r.status}`, 'voice_upload');
  return media;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Asks for the job until it ends or `until` (a clock time) passes. Returns the job, or null when it is still running. */
async function waitFor(jobId, until) {
  for (let i = 0; ; i++) {
    const job = await call('GET', `/jobs/${encodeURIComponent(jobId)}`, null, left(8000, until));
    if (job.status === 'succeeded') return job;
    if (job.status === 'failed' || job.status === 'canceled') throw new VoiceError('voice job failed', 'voice_job', 422);
    // Quick at first (short clips finish in a few seconds), then once every two seconds.
    const pause = i < 4 ? 900 : 2000;
    if (Date.now() + pause > until) return null;
    await sleep(pause);
  }
}

const round = (n) => Math.round(Number(n) * 100) / 100;

/** Joins turns that touch or overlap into [start, end] pairs, in order. */
function spans(turns) {
  const list = turns
    .map((t) => [round(t.start), round(t.end)])
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s)
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const t of list) {
    const last = out[out.length - 1];
    if (last && t[0] <= last[1] + 0.05) last[1] = Math.max(last[1], t[1]);
    else out.push([t[0], t[1]]);
  }
  return out;
}

/**
 * Reads an identify job into what the app needs: how many voices, whether one of them is the learner,
 * how sure, and when the learner and the others spoke. A voice below Lango's threshold is never the
 * learner, whatever the job says. Speaker labels and nothing else leave this function.
 */
export function readIdentify(output, threshold = matchThreshold(), minSec = minMatchSec()) {
  const diar = Array.isArray(output?.diarization) ? output.diarization : [];
  const ident = Array.isArray(output?.identification) ? output.identification : [];
  const prints = Array.isArray(output?.voiceprints) ? output.voiceprints : [];
  const voices = new Set(diar.map((t) => t.speaker).filter(Boolean));

  // How long each voice spoke.
  const spoke = new Map();
  for (const t of diar) if (t.speaker && t.end > t.start) spoke.set(t.speaker, (spoke.get(t.speaker) || 0) + (t.end - t.start));

  // The voice that matched, how sure PyannoteAI is about it, and how much of it there was to judge.
  let confidence = null;
  let heardSec = 0;
  const mine = new Set();
  for (const p of prints) {
    const score = Number(p?.confidence?.[LABEL]);
    if (Number.isFinite(score) && (confidence == null || score > confidence)) {
      confidence = score;
      heardSec = spoke.get(p.speaker) || 0;
    }
    if (p?.match === LABEL && p.speaker && Number.isFinite(score) && score >= threshold && (spoke.get(p.speaker) || 0) >= minSec) mine.add(p.speaker);
  }
  const matched = mine.size > 0;
  // Turns as the identification lists them; an older answer shape without that list falls back to the diarization.
  const turns = ident.length
    ? ident.map((t) => ({ ...t, who: t.diarizationSpeaker || t.speaker }))
    : diar.map((t) => ({ ...t, who: t.speaker }));
  for (const t of turns) if (t.who && t.who !== LABEL) voices.add(t.who);
  // Without the diarization name, a turn carries our label only when PyannoteAI matched it.
  const isMine = (t) => matched && (mine.has(t.who) || t.who === LABEL);
  return {
    voices: voices.size,
    matched,
    confidence: confidence == null ? null : Math.round(confidence),
    threshold,
    // Seconds of the best-scoring voice, and whether that was too little to judge.
    heardSec: round(heardSec),
    short: heardSec < minSec,
    mine: matched ? spans(turns.filter(isMine)) : [],
    others: matched ? spans(turns.filter((t) => !isMine(t))) : [],
  };
}

function finish(kind, job) {
  if (kind === 'voiceprint') {
    const vp = job?.output?.voiceprint;
    if (!vp || typeof vp !== 'string') throw new VoiceError('no voiceprint in answer', 'voice_job', 422);
    return { voiceprint: seal(vp), model: model() };
  }
  return { speakers: readIdentify(job?.output) };
}

/** Starts a job, inside the deadline. Answers with a ticket for its result. */
async function start(kind, body, until) {
  const { jobId } = await call('POST', kind === 'voiceprint' ? '/voiceprint' : '/identify', body, left(15000, until));
  if (!jobId) throw new VoiceError('no job id', 'voice_job');
  return jobTicket(kind, jobId);
}

/** A started job: its result once it ends, or `{ pending }` to ask again when `until` (a clock time) comes first. */
export async function jobResult(ticket, until) {
  const t = readTicket(ticket);
  if (!t) throw new VoiceError('ticket not valid', 'voice_ticket', 400);
  const job = await waitFor(t.jobId, until);
  return job ? finish(t.kind, job) : { pending: jobTicket(t.kind, t.jobId) };
}

/** Makes the learner's voiceprint from their enrollment clip (their voice alone, 30 seconds at most). */
export async function createVoiceprint(buf, mimeType, until) {
  const url = await upload(buf, mimeType, until);
  return jobResult(await start('voiceprint', { url, model: model() }, until), until);
}

/**
 * Uploads a recording and starts the job that finds its voices and says which one, if any, is the learner.
 * Answers with the ticket for jobResult, so a caller with other work to do does not have to wait here.
 */
export async function startIdentify(buf, mimeType, sealed, until) {
  const voiceprint = unseal(sealed);
  if (!voiceprint) throw new VoiceError('voiceprint not readable', 'voice_token', 400);
  const url = await upload(buf, mimeType, until);
  return start('identify', {
    url,
    model: model(),
    voiceprints: [{ label: LABEL, voiceprint }],
    // The threshold is checked again in readIdentify, so a changed default at PyannoteAI cannot loosen it.
    matching: { exclusive: true, threshold: matchThreshold() },
  }, until);
}

/** Finds the voices in a recording and says which one, if any, is the learner. */
export async function identify(buf, mimeType, sealed, until) {
  return jobResult(await startIdentify(buf, mimeType, sealed, until), until);
}
