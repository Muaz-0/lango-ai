# The video's sound: the narration placed line by line on the 60 s timeline, the music under it.
#   python3 mix.py vo/sarah.mp3 vo/lines-sarah.json out/music.wav out/mix.wav
# The music is turned down while the narrator speaks (and comes back up in the pauses), a little room is
# cut out of it where speech lives (1 to 4 kHz), and the sum goes through a limiter so nothing clips.
import json, subprocess, sys, wave, numpy as np
src, linesf, musicf, outf = sys.argv[1:5]
SR = 48000; TOTAL = 60.0; N = int(SR * TOTAL)
L = json.load(open(linesf))
# second at which each line starts to be spoken (the picture and the captions are built around these)
AT = {'01': 0.6, '02': 5.2, '03': 10.85, '04': 16.2, '05': 19.05, '06': 24.3, '07': 27.6, '08': 33.5, '09': 38.2, '10': 42.1, '11': 52.4, '12': 57.0}
TEMPO = {'03': 1.02, '05': 1.03}      # two lines are 2 to 3% faster so they end with their captions
PRE = 0.03; parts = []; prev_end = 0; spoken = []
for i, l in enumerate(L):
    a = max(0, l['start'] - PRE); b = l['end'] + min(0.3, l['gap'] if l['gap'] else 0.3)
    k = TEMPO.get(l['id'], 1.0); d = (b - a) / k; at = AT[l['id']] - (l['start'] - a) / k
    assert at >= prev_end - 0.25, (l['id'], at, prev_end)
    prev_end = at + d
    parts.append(f"[0:a]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS,{'atempo=%s,asetpts=N/SR/TB,' % k if k != 1 else ''}afade=t=in:d=0.012,afade=t=out:st={d-0.06:.3f}:d=0.06,adelay={int(round(at*1000))}:all=1[p{i}]")
    spoken.append((l['id'], AT[l['id']], round(AT[l['id']] + l['dur'] / k, 2)))
fc = 'anullsrc=r=22050:cl=mono,atrim=0:60[base];' + ';'.join(parts) + ';[base]' + ''.join(f'[p{i}]' for i in range(len(L))) + f"amix=inputs={len(L) + 1}:normalize=0:dropout_transition=0,highpass=f=75,apad=whole_dur=60,atrim=0:60,alimiter=limit=0.794:attack=2:release=40:level=0,aresample=48000[o]"
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-filter_complex', fc, '-map', '[o]', '-ac', '1', '-c:a', 'pcm_s16le', 'out/vo-only.wav'], check=True)
json.dump({'at': AT, 'spoken': spoken}, open('out/at.json', 'w'))
for s in spoken: print('line', *s)

def rd(f):
    w = wave.open(f); x = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float64) / 32768
    return x.reshape(-1, w.getnchannels())
vo = rd('out/vo-only.wav')[:N, 0]; mu = rd(musicf)[:N]
vo = np.pad(vo, (0, N - len(vo)))
# room for the voice: a wide 3.5 dB dip in the music around 2.2 kHz
f = np.fft.rfftfreq(N, 1 / SR); dip = 1 - (1 - 10 ** (-3.5 / 20)) * np.exp(-(np.log2(np.maximum(f, 1) / 2200)) ** 2 / (2 * 0.8 ** 2))
mu = np.stack([np.fft.irfft(np.fft.rfft(mu[:, c]) * dip, N) for c in (0, 1)], axis=1)
# is the narrator speaking? (1 ms steps) then a gain that falls in 80 ms and comes back over 600 ms
B = SR // 1000; env = np.sqrt((vo[:N // B * B].reshape(-1, B) ** 2).mean(axis=1)); talking = env > 0.012
BASE = 10 ** (0.5 / 20); DUCK = 10 ** (-7.5 / 20); g = np.empty(len(env)); cur = 1.0
look = 60                                                      # start turning down 60 ms before the first word
tk = np.concatenate([talking[look:], np.zeros(look, bool)]) | talking
for i, on in enumerate(tk):
    target = DUCK if on else 1.0; rate = 1 / 80 if target < cur else 1 / 600
    cur += (target - cur) * rate * 3; g[i] = cur
gain = np.repeat(g, B)[:N] * BASE
t = np.arange(N) / SR
gain *= 1 + 0.35 * np.clip((t - 55.9) / 0.1, 0, 1)             # the last chord a little fuller
gain *= 10 ** (4.0 * np.clip((16 - t) / 16, 0, 1) / 20)        # the quiet opening is lifted so it is heard, and still builds
OUT = 10 ** (-2.7 / 20)                                        # overall level: about -14 LUFS, the usual level online
vo = vo * OUT; gain = gain * OUT
mix = mu * gain[:, None] + vo[:, None]
w = wave.open('out/mix-raw.wav', 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((np.clip(mix, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'out/mix-raw.wav', '-af', 'alimiter=limit=0.84:attack=3:release=60:level=0', '-c:a', 'pcm_s16le', outf], check=True)
db = lambda x: round(float(20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12)), 1)
sp = np.repeat(talking, B)[:N]; mg = (mu * gain[:, None]).mean(axis=1)
print('raw peak', round(float(np.abs(mix).max()), 3))
print('voice while speaking', db(vo[sp]), 'dB | music under the voice', db(mg[sp]), 'dB | music in the pauses', db(mg[~sp & (t > 6) & (t < 56)]), 'dB')
for a, b in ((0, 6), (6, 16), (16, 24), (24, 34), (34, 42), (42, 52), (52, 56), (56, 60)):
    m = (t >= a) & (t < b); print(f'  {a:>2}-{b:<2} s  voice {db(vo[m & sp]) if (m & sp).any() else None}  music under voice {db(mg[m & sp]) if (m & sp).any() else None}  music in pauses {db(mg[m & ~sp]) if (m & ~sp).any() else None}')
