// Web: the reading is captured twice from one microphone stream. A MediaRecorder keeps the full
// recording (compressed, like any Lango session) and a Web Audio node hands raw samples to the
// Chunker, which cuts the overlapping pieces that are transcribed while the learner reads.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Chunker, levelOf, toPcm16, wavBase64 } from './wav';
import { useLevelValue } from './recorderMeter';
import { micOff, micOn } from './recording';

export type Piece = { audio: string; mime: string; t0: number; t1: number };
export type Take = { uri: string; mime: string; duration: number; blob?: Blob };

export const liveSupported = () =>
  typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined' && typeof AudioContext !== 'undefined';

export function useLiveCapture(onPiece: (p: Piece) => void) {
  const [live, setLive] = useState(false);
  // Loudness goes to the halo only; the screen redraws once per whole second of reading.
  const level = useLevelValue();
  const [seconds, setSeconds] = useState(0);
  const onPieceRef = useRef(onPiece);
  useEffect(() => {
    onPieceRef.current = onPiece;
  }, [onPiece]);
  const rig = useRef<{ stream: MediaStream; ctx: AudioContext; node: ScriptProcessorNode; rec: MediaRecorder; parts: Blob[]; chunker: Chunker; done: Promise<void> } | null>(null);

  const start = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    const ctx = new AudioContext();
    if (ctx.state === 'suspended') await ctx.resume();
    const source = ctx.createMediaStreamSource(stream);
    const node = ctx.createScriptProcessor(4096, 1, 1);
    const chunker = new Chunker((p) => onPieceRef.current({ audio: wavBase64(p.pcm), mime: 'audio/wav', t0: p.t0, t1: p.t1 }));
    let lastUi = 0;
    node.onaudioprocess = (e) => {
      const pcm = toPcm16(e.inputBuffer.getChannelData(0), ctx.sampleRate);
      chunker.push(pcm);
      const now = Date.now();
      if (now - lastUi > 120) {
        lastUi = now;
        level.setValue(levelOf(pcm));
        const whole = Math.floor(chunker.seconds);
        setSeconds((prev) => (prev === whole ? prev : whole));
      }
    };
    source.connect(node);
    // A silent output keeps the node running in every browser without playing the mic back.
    const mute = ctx.createGain();
    mute.gain.value = 0;
    node.connect(mute);
    mute.connect(ctx.destination);
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported?.(m));
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const done = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
    rec.start();
    await micOn();
    rig.current = { stream, ctx, node, rec, parts, chunker, done };
    setSeconds(0);
    setLive(true);
  }, [level]);

  const stop = useCallback(async (): Promise<Take | null> => {
    const r = rig.current;
    if (!r) return null;
    rig.current = null;
    setLive(false);
    level.setValue(0);
    r.node.onaudioprocess = null;
    r.chunker.finish();
    if (r.rec.state !== 'inactive') r.rec.stop();
    await r.done;
    r.stream.getTracks().forEach((t) => t.stop());
    r.node.disconnect();
    r.ctx.close().catch(() => {});
    await micOff();
    const blob = new Blob(r.parts, { type: r.rec.mimeType || 'audio/webm' });
    return { uri: URL.createObjectURL(blob), mime: blob.type, duration: r.chunker.seconds, blob };
  }, [level]);

  // Leaving the screen mid-reading turns the mic off.
  useEffect(
    () => () => {
      const r = rig.current;
      if (!r) return;
      rig.current = null;
      r.node.onaudioprocess = null;
      if (r.rec.state !== 'inactive') r.rec.stop();
      r.stream.getTracks().forEach((t) => t.stop());
      r.ctx.close().catch(() => {});
      micOff();
    },
    [],
  );

  return { live, level, seconds, start, stop, supported: liveSupported() };
}
