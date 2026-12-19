// Phones: expo-audio's audio stream gives raw 16 kHz samples while the learner reads, and writes the
// whole reading to a WAV file at the same time. The Chunker cuts the overlapping pieces that are
// transcribed live. Needs an app build with expo-audio 58 (the stream is native code).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAudioStream, type AudioStreamBuffer } from 'expo-audio';
import { Chunker, RATE, levelOf, resample16, wavBase64 } from './wav';
import { useLevelValue } from './recorderMeter';
import { micOff, micOn } from './recording';

export type Piece = { audio: string; mime: string; t0: number; t1: number };
export type Take = { uri: string; mime: string; duration: number; blob?: Blob };

export function useLiveCapture(onPiece: (p: Piece) => void) {
  const [live, setLive] = useState(false);
  // Loudness goes to the halo only; the screen redraws once per whole second of reading.
  const level = useLevelValue();
  const [seconds, setSeconds] = useState(0);
  const onPieceRef = useRef(onPiece);
  useEffect(() => {
    onPieceRef.current = onPiece;
  }, [onPiece]);
  const chunker = useRef<Chunker | null>(null);
  const lastUi = useRef(0);

  const onBuffer = useCallback((b: AudioStreamBuffer) => {
    const c = chunker.current;
    if (!c) return;
    let pcm: Int16Array = new Int16Array(b.data);
    if (b.channels > 1) pcm = pcm.filter((_, i) => i % b.channels === 0);
    pcm = resample16(pcm, b.sampleRate || RATE);
    c.push(pcm);
    const now = Date.now();
    if (now - lastUi.current > 120) {
      lastUi.current = now;
      level.setValue(levelOf(pcm));
      const whole = Math.floor(c.seconds);
      setSeconds((prev) => (prev === whole ? prev : whole));
    }
  }, [level]);
  const { stream } = useAudioStream({ sampleRate: RATE, channels: 1, encoding: 'int16', onBuffer });

  const start = useCallback(async () => {
    if (!stream) throw new Error('Live listening is not available in this app build.');
    chunker.current = new Chunker((p) => onPieceRef.current({ audio: wavBase64(p.pcm), mime: 'audio/wav', t0: p.t0, t1: p.t1 }));
    await micOn();
    await stream.start();
    await stream.startFileRecordingAsync({ directory: 'cache', format: 'wav' });
    setSeconds(0);
    setLive(true);
  }, [stream]);

  const stop = useCallback(async (): Promise<Take | null> => {
    const c = chunker.current;
    if (!stream || !c) return null;
    setLive(false);
    level.setValue(0);
    let uri = '';
    let duration = c.seconds;
    try {
      const file = await stream.stopFileRecordingAsync();
      uri = file.uri;
      duration = file.duration || duration;
    } catch {}
    stream.stop();
    chunker.current = null;
    c.finish();
    await micOff();
    return uri ? { uri, mime: 'audio/wav', duration } : null;
  }, [stream, level]);

  useEffect(
    () => () => {
      if (chunker.current && stream) {
        chunker.current = null;
        stream.stopFileRecordingAsync().catch(() => {});
        stream.stop();
        micOff();
      }
    },
    [stream],
  );

  return { live, level, seconds, start, stop, supported: !!stream };
}
