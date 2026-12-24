import { cors, readBody, sendBad, send, env, trace } from './_lib/util.js';
import { transcribeAudio } from './_lib/speech.js';
import { overLimit } from './_lib/rateLimit.js';
import { createVoiceprint, identify, jobResult, startIdentify, voiceReady, VoiceError } from './_lib/voiceprint.js';

/** Largest recording accepted, in bytes (the hosting already refuses requests over about 4.5 MB). */
export const MAX_AUDIO_BYTES = 3.5 * 1024 * 1024;

export default async function handler(req, res) {
  if (!cors(res, req)) return send(res, 403, { error: 'Not allowed from this site.', code: 'origin' });
  if (req.method === 'OPTIONS') return send(res, 200, {});
  const { info } = trace(req, res, 'transcribe');
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  if (await overLimit(req, res, 'transcribe')) return;
  const started = Date.now();

  try {
    const { audio, mimeType = 'audio/m4a', language = 'en', force = false, voiceAction, voiceprint, job, waitSec } = await readBody(req);
    // Voice recognition shares this function (and its upload limits) instead of adding another one.
    const voice = ['enroll', 'check', 'result'].includes(voiceAction) ? voiceAction : null;
    if (voice) {
      info.voice = voice;
      if (await overLimit(req, res, 'voice')) return;
      if (!voiceReady()) return send(res, 503, { error: 'Voice recognition is not set up on this server yet.', code: 'voice_off' });
      // The app says how long it will wait for a job that is still running (40 seconds at most).
      if (voice === 'result') return send(res, 200, await jobResult(job, started + Math.min(40, Math.max(1, Number(waitSec) || 40)) * 1000));
    } else if (!env('GROQ_API_KEY')) {
      return send(res, 503, { error: 'Transcription is not configured', code: 'no_key' });
    }
    if (!audio || typeof audio !== 'string') return send(res, 400, { error: 'Missing audio' });

    // Checked on the text before decoding, so an oversized upload costs no memory. The app keeps one
    // recording under about 3.3 MB (src/lib/recordingLimit.ts); base64 is 4 characters for 3 bytes.
    if (audio.length > Math.ceil((MAX_AUDIO_BYTES * 4) / 3) + 200) {
      return send(res, 413, { error: 'Recording is too long', code: 'too_large' });
    }
    const base64 = audio.includes(',') ? audio.split(',').pop() : audio;
    const buf = Buffer.from(base64, 'base64');
    info.bytes = buf.length;
    info.mime = String(mimeType).split(';')[0].slice(0, 40);
    if (buf.length < 1000) return send(res, 400, { error: 'Recording is too short', code: 'too_short' });
    if (buf.length > MAX_AUDIO_BYTES) return send(res, 413, { error: 'Recording is too long', code: 'too_large' });

    if (voice === 'enroll') return send(res, 200, await createVoiceprint(buf, mimeType, started + 40000));
    if (voice === 'check') return send(res, 200, await identify(buf, mimeType, voiceprint, started + 40000));

    // A learner who turned voice recognition on sends their sealed voiceprint with the recording. The voices
    // are told apart while the words are written down, from the one upload. The transcript never waits long
    // for it: the job must be started within 20 seconds, and once the words are ready it gets 6 seconds more.
    // After that the app receives a ticket to ask again, or `speakers: null` when voice recognition failed.
    const wanted = typeof voiceprint === 'string' && Boolean(voiceprint);
    const idJob = wanted && voiceReady()
      ? startIdentify(buf, mimeType, voiceprint, started + 20000).catch((e) => { info.voiceCode = e?.code || 'voice_error'; return null; })
      : null;
    const out = await transcribeAudio(buf, mimeType, undefined, ['ar', 'fr', 'es', 'de'].includes(language) ? language : 'en', { force: force === true });
    info.audioSec = out.duration;
    info.words = out.words?.length || 0;
    if (wanted) {
      out.speakers = null;
      const ticket = idJob ? await idJob : null;
      if (ticket) {
        const heard = await jobResult(ticket, Math.min(Date.now() + 6000, started + 50000)).catch((e) => { info.voiceCode = e?.code || 'voice_error'; return null; });
        if (heard) out.speakers = heard.speakers || { pending: heard.pending };
        info.voices = heard?.speakers?.voices;
        info.voiceMatched = heard?.speakers?.matched;
      }
    }
    return send(res, 200, out);
  } catch (e) {
    if (sendBad(res, e)) return;
    if (e instanceof VoiceError) {
      info.code = e.code;
      console.error('voice failed', e.code);
      return send(res, e.status, { error: 'Voice recognition is not available right now. Please try again.', code: e.code });
    }
    info.code = e?.code || e?.name || 'error';
    console.error('transcribe failed', e?.message);
    // Groq answers 400 when it cannot decode the file: the recording itself is the problem, not a busy service.
    if (e?.code === 'groq_400') return send(res, 422, { error: 'We could not read this recording. Please record again.', code: e.code });
    if (e?.code?.startsWith?.('groq_')) return send(res, 502, { error: 'Transcription service is busy. Please try again.', code: e.code });
    return send(res, 500, { error: 'Could not transcribe this recording.', code: e?.name === 'AbortError' ? 'timeout' : 'server' });
  }
}
