// A hands-free call on an iPhone or iPad browser. Those phones change the whole sound system each time a page
// opens or closes the microphone, and that can stop a voice in the middle of a line, refuse to play the next
// one, or leave the loudness meter asleep, so the call no longer notices that an answer is over. For the length
// of a call this file therefore keeps one sound output and one microphone connection, both opened by the
// person's own tap, the way a phone call does.
// The microphone connection is muted at its source except on the person's turn: while the other side talks
// nothing can be heard, recorded or sent. It is closed when the app is left, when the call stops listening by
// itself, and when the last word of the goodbye has been said.
// Other browsers and the phone apps do not use any of this.
import { Platform } from 'react-native';
import type { AudioRecorder } from 'expo-audio';
import { setCallVoice, type VoicePlayer } from './voice';
import { stretch } from './stretch';

/** iPhone and iPad browsers all share one engine, whatever their name (an iPad can say it is a Mac). */
export const isApplePhoneWeb = () =>
  Platform.OS === 'web' && typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

const awake = (audio: AudioContext) => audio.state === 'running';
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* The voice: one output for the whole call. */

let ctx: AudioContext | null = null;
/** This output went silent for good once: the rest of the call uses the usual player. */
let broken = false;
let out: Output | null = null;
type Output = { gain: GainNode; el: HTMLAudioElement; /** Straight to the speaker, because the phone refused the element. */ direct: boolean };

/** Makes sure the output really sounds. When the phone refuses it, the voice goes straight to the speaker. */
async function sounding(to: Output) {
  if (to.direct || !to.el.paused) return;
  try {
    await Promise.race([to.el.play(), wait(800)]);
  } catch (e) {
    if (out !== to || !ctx || to.direct || (e as Error)?.name === 'AbortError') return;
    to.direct = true;
    to.el.pause();
    to.gain.disconnect();
    to.gain.connect(ctx.destination);
  }
}

/** Starts the call's sound output. Call it inside the tap, before anything is awaited. */
export function openCallSound(audio: AudioContext | null) {
  if (!audio || out || !isApplePhoneWeb()) return;
  try {
    ctx = audio;
    const gain = audio.createGain();
    // Played as a stream, like the other side of a phone call: with the microphone connected, these phones
    // turn every other kind of web sound down.
    const dest = audio.createMediaStreamDestination();
    gain.connect(dest);
    const el = new Audio();
    el.srcObject = dest.stream;
    out = { gain, el, direct: false };
    broken = false;
    sounding(out);
    setCallVoice(playLine);
    document.addEventListener('visibilitychange', onHidden);
  } catch {
    closeCallSound();
  }
}

/** The end of the call: no sound output and no microphone are left behind. */
export function closeCallSound() {
  setCallVoice(null);
  needsSink = false;
  closeCallMic();
  recorder?.forget();
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onHidden);
  if (out) {
    try { out.el.pause(); out.el.srcObject = null; out.gain.disconnect(); } catch {}
  }
  out = null;
}

/** Plays one line to its end, whatever interrupts it. Null when this output cannot play: the usual one is used. */
async function playLine(uri: string, rate: number, onEnd: () => void): Promise<VoicePlayer | null> {
  const audio = ctx;
  const to = out;
  if (!audio || !to || broken) return null;
  try {
    if (!awake(audio)) await Promise.race([audio.resume().catch(() => {}), wait(800)]);
    if (!awake(audio)) return null;
    let buffer = await audio.decodeAudioData(await (await fetch(uri)).arrayBuffer());
    if (rate !== 1) {
      const slow = stretch(buffer.getChannelData(0), rate, buffer.sampleRate);
      buffer = audio.createBuffer(1, slow.length, buffer.sampleRate);
      buffer.getChannelData(0).set(slow);
    }
    await sounding(to);
    if (out !== to) return null;
    to.gain.gain.value = 1;

    // A phone call, Siri or a change of headset can stop the output. The line then waits where it was, and goes
    // on from there (a moment earlier, so no word is lost). When the phone gives no sound back for 4 seconds the
    // line is given up, so the call goes on.
    let node: AudioBufferSourceNode | null = null;
    let from = 0;
    let began = 0;
    let over = false;
    const at = () => Math.min(buffer.duration, node ? from + Math.max(0, audio.currentTime - began) : from);
    const hold = () => {
      if (!node) return;
      from = Math.max(0, at() - 0.2);
      const was = node;
      node = null;
      was.onended = null;
      try { was.stop(); } catch {}
      was.disconnect();
    };
    const go = () => {
      const n = audio.createBufferSource();
      n.buffer = buffer;
      n.connect(to.gain);
      n.onended = finish;
      began = audio.currentTime;
      node = n;
      n.start(0, from);
    };
    const stop = () => {
      if (over) return;
      over = true;
      clearInterval(guard);
      to.el.removeEventListener('pause', onPause);
      hold();
    };
    const finish = () => { if (!over) { stop(); onEnd(); } };
    const onPause = async () => {
      if (over || to.direct || !node) return;
      hold();
      if (document.visibilityState !== 'hidden') await sounding(to);
      if (!over && !node && (to.direct || !to.el.paused)) go();
    };
    let last = -1;
    let stuck = 0;
    const guard = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (!awake(audio)) audio.resume().catch(() => {});
      else if (!node) sounding(to).then(() => { if (!over && !node && (to.direct || !to.el.paused)) go(); });
      const now = node ? audio.currentTime : last;
      stuck = now > last ? 0 : stuck + 1;
      last = now;
      if (stuck >= 16) { broken = true; finish(); }
    }, 250);
    to.el.addEventListener('pause', onPause);
    go();
    return {
      // In the time of the recording itself, which the mouth follows.
      get currentTime() { return at() * rate; },
      get duration() { return buffer.duration * rate; },
      set volume(v: number) { to.gain.gain.value = v; },
      pause: stop,
      remove: stop,
    };
  } catch {
    return null;
  }
}

/* The microphone: one connection for the whole call, muted except on the person's turn. */

let stream: MediaStream | null = null;
/** This phone only runs the loudness meter when it leads to the output: learned once, kept for the call. */
let needsSink = false;
const usable = (s: MediaStream | null) => !!s && s.getAudioTracks().some((x) => x.readyState === 'live' && !x.muted);
const mute = (s: MediaStream | null, on: boolean) => s?.getAudioTracks().forEach((x) => { x.enabled = !on; });

/** Connects the microphone for the call, muted. Rejects when it is not allowed. */
export async function openCallMic(): Promise<MediaStream> {
  if (stream && usable(stream)) {
    mute(stream, true);
    return stream;
  }
  closeCallMic();
  const s = await navigator.mediaDevices.getUserMedia({ audio: true });
  mute(s, true);
  if (stream) closeCallMic();
  // Left while the phone was still connecting it.
  if (!out || document.visibilityState === 'hidden') {
    s.getTracks().forEach((x) => x.stop());
    throw new Error('call left');
  }
  stream = s;
  return s;
}

/** Disconnects the microphone: the call goes on without listening until the person taps it again. */
export function closeCallMic() {
  stream?.getTracks().forEach((x) => x.stop());
  stream = null;
}

function onHidden() {
  if (document.visibilityState === 'hidden') closeCallMic();
}

const BITS = 96000;

/** The part of the usual recorder that a call needs, on the call's own microphone connection. */
class CallRecorder {
  uri: string | null = null;
  stream: MediaStream | null = null;
  private rec: MediaRecorder | null = null;
  private file: Promise<Blob> | null = null;
  private began = 0;
  private meter: { source: MediaStreamAudioSourceNode; node: AnalyserNode; data: Float32Array<ArrayBuffer>; sink?: GainNode } | null = null;
  /** Readings in a row with no sound at all, which an open microphone never gives. */
  private deadSince = 0;

  async prepareToRecordAsync() {
    this.forget();
    this.unmeter();
    const s = await openCallMic();
    const type = 'audio/webm';
    const rec = new MediaRecorder(s, { ...(MediaRecorder.isTypeSupported(type) ? { mimeType: type } : null), bitsPerSecond: BITS });
    this.stream = s;
    this.rec = rec;
    // Collected from the start: when the phone takes the microphone away the recorder ends by itself.
    this.file = new Promise((done) => {
      const parts: Blob[] = [];
      rec.addEventListener('dataavailable', (e) => parts.push(e.data));
      rec.addEventListener('stop', () => done(new Blob(parts, { type: rec.mimeType || parts[0]?.type })));
    });
    if (ctx) {
      if (!awake(ctx)) ctx.resume().catch(() => {});
      const source = ctx.createMediaStreamSource(s);
      const node = ctx.createAnalyser();
      node.fftSize = 2048;
      source.connect(node);
      this.meter = { source, node, data: new Float32Array(node.fftSize) };
      if (needsSink) this.lead();
    }
  }

  record() {
    if (!this.rec) throw new Error('not prepared');
    mute(this.stream, false);
    try {
      this.rec.start();
    } catch (e) {
      // Never left open by a start that failed.
      mute(this.stream, true);
      this.rec = null;
      this.unmeter();
      throw e;
    }
    this.began = Date.now();
  }

  /** Ends the take and mutes the microphone at once. */
  async stop() {
    const { rec, file } = this;
    mute(this.stream, true);
    this.unmeter();
    this.rec = null;
    this.stream = null;
    if (!rec || !file) return;
    if (rec.state !== 'inactive') rec.stop();
    else if (!this.began) return; // never started: there is no file to wait for
    this.began = 0;
    const blob = await file;
    this.uri = blob.size ? URL.createObjectURL(blob) : null;
  }

  /** Leads the meter to the output through a gain of zero: nothing of the microphone can be heard. */
  private lead() {
    const m = this.meter;
    if (!m || !ctx || m.sink) return;
    try {
      const sink = ctx.createGain();
      sink.gain.value = 0;
      // The silent end first, so that the gain is already zero when the microphone reaches it.
      sink.connect(ctx.destination);
      m.node.connect(sink);
      m.sink = sink;
    } catch {}
  }

  private unmeter() {
    this.deadSince = 0;
    try { this.meter?.node.disconnect(); this.meter?.sink?.disconnect(); } catch {}
    this.meter?.source.disconnect();
    this.meter = null;
  }

  /** Drops the last take's sound. */
  forget() {
    if (this.uri) URL.revokeObjectURL(this.uri);
    this.uri = null;
  }

  getStatus() {
    // Not recording once the phone has taken the microphone away, even if the recorder has not noticed.
    const on = this.rec?.state === 'recording' && usable(this.stream);
    return { canRecord: !!this.rec, isRecording: on, durationMillis: this.began ? Date.now() - this.began : 0, mediaServicesDidReset: false, url: this.uri, metering: on ? this.level() : undefined };
  }

  private level(): number | undefined {
    const m = this.meter;
    if (!m || !ctx) return undefined;
    // An interrupted meter would never hear the answer end.
    if (!awake(ctx)) { ctx.resume().catch(() => {}); return undefined; }
    m.node.getFloatTimeDomainData(m.data);
    let sum = 0;
    for (const x of m.data) sum += x * x;
    const rms = Math.sqrt(sum / m.data.length);
    if (rms) { this.deadSince = 0; return 20 * Math.log10(rms); }
    // An open microphone never gives no sound at all. Some of these phones do not run a meter that leads
    // nowhere, and the call would then never notice that an answer is over. After two seconds of that the
    // meter is led to the output, silently, so the phone has a reason to run it.
    const now = Date.now();
    this.deadSince ||= now;
    if (now - this.deadSince >= 2000 && !m.sink) { needsSink = true; this.lead(); }
    return -160;
  }
}

let recorder: CallRecorder | null = null;
/** The recorder for a call on these phones, or undefined where the usual one is right. */
export function callRecorder(): AudioRecorder | undefined {
  if (!isApplePhoneWeb()) return undefined;
  recorder = recorder || new CallRecorder();
  return recorder as unknown as AudioRecorder;
}
