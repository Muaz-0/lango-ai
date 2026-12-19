// Phones: expo-audio's player, moved to `start` and paused at `end`.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

let player: AudioPlayer | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

function clear() {
  if (timer) clearInterval(timer);
  timer = null;
  if (player) {
    try {
      player.pause();
      player.remove();
    } catch {}
  }
  player = null;
}

export const engine = {
  async play(uri: string, from: number, end: number | null, onPos: (s: number) => void, onEnd: () => void): Promise<number> {
    clear();
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    const p = createAudioPlayer({ uri });
    player = p;
    // Wait until the file is loaded, so seeking lands where it should.
    for (let i = 0; i < 50 && !p.isLoaded; i++) await new Promise((r) => setTimeout(r, 60));
    if (player !== p) return 0;
    const total = p.duration || 0;
    if (from > 0) await p.seekTo(from);
    p.play();
    timer = setInterval(() => {
      if (player !== p) return;
      const t = p.currentTime;
      onPos(t);
      const stopAt = end ?? total;
      if ((stopAt && t >= stopAt - 0.02) || (!p.playing && t > from + 0.2 && p.currentTime >= (p.duration || 0) - 0.1)) {
        clear();
        onEnd();
      }
    }, 80);
    return total;
  },
  stop() {
    clear();
  },
};
