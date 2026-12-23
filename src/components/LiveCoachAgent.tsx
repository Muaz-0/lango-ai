// The Live Coach engine. It is mounted once for the whole app and does nothing until the person turns the
// Live Coach on with a tap (useLiveSwitch). While it is on:
//  - the microphone stays open and what is heard is cut into parts of two minutes;
//  - each part is kept on the device only until it has been written down by the AI, then deleted;
//  - parts are joined into conversations (liveBuffer) and each conversation becomes a session, the same
//    way a take from the Record screen does, so it shows up in the weekly report;
//  - a bar stays on screen on every page (LiveCoachBar), with the way to turn it off.
// It stands aside while any other part of the app records (Record, practice takes, the talk, Santa), so two
// recorders never share the microphone. A part in which nothing as loud as a voice was heard is not uploaded.
// It never turns itself on: after the app is closed or reloaded the Live Coach is off.
// Phone apps: builds with background recording keep listening when the screen locks; what was heard is
// sent once the app is open again, because phones pause the network in the background. A web page cannot
// listen after it is closed.
// It updates React state only when it starts, stops or saves a session (never per second), and it logs
// nothing that was said.
import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { transcribe } from '@/lib/api';
import { countWords } from '@/lib/analysis';
import { audioUri, dropRecording, keepRecording, recordingsNamed, type AudioRef } from '@/lib/audioStore';
import { addPart, EMPTY_TALK, endTalk, type LiveTalk } from '@/lib/liveBuffer';
import { getLive, setLive, useLiveCoach } from '@/lib/liveCoach';
import { hasNewNative } from '@/lib/liveSpeech';
import { buildSession } from '@/lib/pipeline';
import { levelOf } from '@/lib/recorderMeter';
import { LONG_BPS } from '@/lib/recordingLimit';
import { useRecordingNow } from '@/lib/recordingSignal';
import { useStore } from '@/lib/store';
import type { ContextKey } from '@/lib/theme';
import { usePracticeLanguage } from '@/lib/usePractice';

// Where the microphone may stay open while Lango is not in front: browsers (a laptop tab in a meeting keeps
// recording; a phone browser may stop it, which the engine notices and recovers from) and phone apps built
// with background recording.
const BACKGROUND_OK = Platform.OS === 'web' || hasNewNative();
const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true, web: { mimeType: 'audio/webm', bitsPerSecond: LONG_BPS } };
/** One part: short enough to upload on any phone, long enough to keep sentences whole. Tests may shorten it. */
const partSec = () => Number((globalThis as { __langoLivePartSec?: number }).__langoLivePartSec) || 120;
/** Parts waiting to be sent (no network, or the phone app in the background). Ten hours at most. */
const MAX_WAITING = 300;
/** The loudness (0 to 1) from which a part may hold a voice. Low on purpose (about -50 dBFS): a far voice in a meeting room must not be thrown away as silence. */
const VOICE_LEVEL = 0.08;
/** How often one part is sent again when the network fails, and how long to wait in between. */
const TRIES = 5;
const RETRY_MS = 20000;
const NAME = 'live-';
const CONTEXTS: ContextKey[] = ['casual', 'professional', 'academic', 'presentation'];

/** `quiet`: a part in which nothing as loud as a voice was heard. It is not uploaded; it ends the conversation. */
type Job = { ref: AudioRef; sec: number } | { quiet: true } | null;

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, wait(ms).then(() => { throw new Error('timed out'); })]);

export function LiveCoachAgent() {
  const live = useLiveCoach();
  const elsewhere = useRecordingNow();
  const { profile, addSession } = useStore();
  const { target, variety } = usePracticeLanguage();
  const recorder = useAudioRecorder(PRESET as any);
  // It stands aside whenever another part of the app has the microphone.
  const want = live.on && !elsewhere && !live.busy;

  // What the engine reads when it works, always the latest values.
  const now = useRef({ want, target, variety, context: 'professional' as ContextKey, addSession });
  useEffect(() => {
    now.current = { want, target, variety, context: CONTEXTS.includes(profile?.goal as ContextKey) ? (profile?.goal as ContextKey) : 'professional', addSession };
  });

  const rec = useRef({ active: false, startedAt: 0, busy: false, again: false, peak: 0, metered: false, lastUri: '', failed: 0 });
  const open = useRef<LiveTalk>(EMPTY_TALK);
  const waiting = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());

  /** Sends one part to be written down, adds it to the open conversation, and coaches a finished one. */
  const work = useCallback(async (job: Job, last: boolean) => {
    const c = now.current;
    const coach = async (talk: LiveTalk) => {
      const session = await buildSession({ transcript: talk.text, context: c.context, source: 'voice', durationSec: Math.round(talk.sec), target: c.target, variety: c.variety });
      await c.addSession({ ...session, live: true });
      setLive({ saved: getLive().saved + 1 });
    };
    const add = async (text: string, sec: number) => {
      const out = addPart(open.current, { text, words: countWords(text), sec });
      open.current = out.open;
      if (out.talk) await coach(out.talk);
    };
    try {
      if (job && 'quiet' in job) await add('', 0);
      else if (job) {
        try {
          let res = null;
          for (let i = 0; i < TRIES && !res; i++) {
            // Phones pause the network in the background: wait until the app is open again.
            if (Platform.OS !== 'web') await whenActive();
            const uri = await audioUri(job.ref);
            if (!uri) break; // the part is gone (all data was deleted meanwhile)
            try { res = await transcribe(uri, c.target); } catch { if (i < TRIES - 1) await wait(RETRY_MS * (i + 1)); }
          }
          if (!res) throw new Error('part not sent');
          // Another language than the one being practiced is not coached (Whisper would quietly translate it).
          const mine = !res.detected || res.detected === c.target;
          await add(mine ? res.text : '', res.duration ?? job.sec);
        } finally {
          waiting.current -= 1;
          dropRecording(job.ref); // the sound is not kept once it has been written down (or could not be sent)
        }
      }
    } catch {
      setLive({ note: 'lost' });
    }
    if (last) {
      const talk = endTalk(open.current);
      open.current = EMPTY_TALK;
      if (talk) { try { await coach(talk); } catch { setLive({ note: 'lost' }); } }
    }
  }, []);
  const queue = useCallback((job: Job, last: boolean) => { chain.current = chain.current.then(() => work(job, last)); }, [work]);

  // Parts that were never sent because the app was closed while they waited: they go first, now that the
  // person has turned the Live Coach on again. (This component only exists after that tap.)
  useEffect(() => {
    recordingsNamed(NAME).then((refs) => { for (const ref of refs.slice(0, MAX_WAITING)) { waiting.current += 1; queue({ ref, sec: 0 }, false); } });
  }, [queue]);

  const begin = useCallback(async () => {
    const r = rec.current;
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, ...(BACKGROUND_OK && Platform.OS !== 'web' ? { allowsBackgroundRecording: true } : null) });
    await recorder.prepareToRecordAsync();
    recorder.record();
    r.active = true;
    r.startedAt = Date.now();
    r.peak = 0;
    r.metered = false;
    setLive({ listening: true });
  }, [recorder]);

  /** Ends the part being recorded and puts it in line. `last`: the microphone is closing, not just turning a page. */
  const end = useCallback(async (last: boolean) => {
    const r = rec.current;
    const sec = (Date.now() - r.startedAt) / 1000;
    r.active = false;
    // A recorder whose microphone already ended by itself may never answer stop(): do not wait for it.
    let stopped = false;
    if (recorder.isRecording) { try { await within(recorder.stop(), 3000); stopped = true; } catch {} }
    const uri = stopped ? recorder.uri || '' : '';
    const fresh = !!uri && uri !== r.lastUri; // never send the part before this one twice
    if (fresh) r.lastUri = uri;
    let job: Job = null;
    if (sec >= 2 && fresh) {
      // Nothing as loud as a voice in the whole part: do not upload silence.
      if (r.metered && r.peak < VOICE_LEVEL) job = { quiet: true };
      else if (waiting.current < MAX_WAITING) {
        const ref = await keepRecording(uri, `${NAME}${Date.now().toString(36)}`);
        if (ref) { waiting.current += 1; r.failed = 0; job = { ref, sec }; } else r.failed += 1;
      } else r.failed += 1;
      if (!job) setLive({ note: 'lost' });
    }
    if (Platform.OS === 'web' && uri.startsWith('blob:')) { try { URL.revokeObjectURL(uri); } catch {} }
    queue(job, last);
    if (last) setLive({ listening: false });
    // Twice in a row nothing could be kept: stop, instead of listening and throwing it away.
    if (r.failed >= 2) { r.failed = 0; setLive({ on: false }); }
    // Give the microphone back only when the Live Coach itself is off. When it only stands aside for another
    // recorder, changing the audio mode here would cut that recording on iPhones.
    if (last && !getLive().on && Platform.OS !== 'web') setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
  }, [recorder, queue]);

  /** Brings the microphone in line with what is wanted. One at a time; a request during one runs after it. */
  const sync = useCallback(async (turn = false) => {
    const r = rec.current;
    if (r.busy) { r.again = true; return; }
    r.busy = true;
    const should = () => now.current.want && getLive().on && (BACKGROUND_OK || AppState.currentState === 'active');
    try {
      let first = true;
      do {
        r.again = false;
        if (r.active && (!should() || (first && turn))) await end(!should());
        if (!r.active && should()) await begin();
        first = false;
      } while (r.again);
    } catch {
      // The microphone could not be opened: say so and turn off, instead of pretending to listen. What was
      // heard before is still coached.
      r.active = false;
      r.again = false;
      queue(null, true);
      setLive({ on: false, listening: false, note: 'mic' });
    } finally {
      r.busy = false;
    }
  }, [begin, end, queue]);

  useEffect(() => { sync(); }, [want, sync]);

  // Once a second, without touching React state: how loud it is, whether the part is full, and whether the
  // microphone is still open (a call, a headset or a hidden phone browser can take it).
  useEffect(() => {
    if (!want) return;
    const id = setInterval(() => {
      const r = rec.current;
      if (!r.active || r.busy) return;
      try {
        const st = recorder.getStatus();
        if (st.metering != null) { r.metered = true; const lv = levelOf(st.metering); if (lv > r.peak) r.peak = lv; }
      } catch {}
      if ((Date.now() - r.startedAt) / 1000 >= partSec() || !recorder.isRecording) sync(true);
    }, 1000);
    return () => clearInterval(id);
  }, [want, recorder, sync]);

  // Leaving and coming back. Where the microphone cannot stay open in the background, the part ends there.
  useEffect(() => {
    const sub = AppState.addEventListener('change', () => { if (getLive().on || rec.current.active) sync(); });
    return () => sub.remove();
  }, [sync]);

  // The app is closing: release the microphone.
  useEffect(() => () => { if (rec.current.active) { try { recorder.stop().catch(() => {}); } catch {} } }, [recorder]);

  return null;
}

function whenActive(): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise((resolve) => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') { sub.remove(); resolve(); } });
  });
}
