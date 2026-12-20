# The intro video's background music: an original instrumental written as code (no samples, no library
# track, nothing to license). 120 beats a minute, D major, one chord per bar (2 s), 60 s long.
# It builds with the picture: quiet under the opening question, pulse when the phone appears (6 s),
# bass and kick when the talking starts (16 s), claps for the report (24 s), hats for "learn" (34 s),
# full for "improve" (42 s), a lift under the slogan (52 s) and a final ringing chord (56 s) that fades out.
import numpy as np, wave, sys
SR = 48000; BEAT = 0.5; BAR = 2.0; TOTAL = 60.0
N = int(SR * TOTAL)
rng = np.random.default_rng(7)
L = np.zeros(N + SR * 4, dtype=np.float64); R = np.zeros_like(L)      # dry bus
WL = np.zeros_like(L); WR = np.zeros_like(L)                            # what goes to the reverb
hz = lambda m: 440.0 * 2 ** ((m - 69) / 12)

def put(buf, at, x, g=1.0):
    i = int(round(at * SR)); buf[i:i + len(x)] += x * g

def fft_band(x, lo, hi):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    X[(f < lo) | (f > hi)] = 0
    return np.fft.irfft(X, len(x))

def pad(freq, dur, nh, cents):
    t = np.arange(int((dur + 0.9) * SR)) / SR; f = freq * 2 ** (cents / 1200)
    x = sum(np.sin(2 * np.pi * f * n * t + n) / n ** 1.6 for n in range(1, nh + 1) if f * n < 9000)
    env = np.minimum(1, t / 0.5) * np.minimum(1, np.maximum(0, (dur + 0.9 - t) / 0.9))
    return x * env

def pluck(freq, dur, bright):
    t = np.arange(int(dur * SR)) / SR
    x = sum(np.sin(2 * np.pi * freq * n * t) / n * np.exp(-t * (4 + n * (9 - 5 * bright))) for n in range(1, 9) if freq * n < 10000)
    return x * np.minimum(1, t / 0.004)

def bass(freq, dur):
    t = np.arange(int(dur * SR)) / SR
    x = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(4 * np.pi * freq * t) + 0.12 * np.sin(6 * np.pi * freq * t)
    return x * np.minimum(1, t / 0.01) * np.minimum(1, (dur - t) / 0.05)

def kick():
    t = np.arange(int(0.32 * SR)) / SR
    ph = 2 * np.pi * (46 * t + 95 / 28 * (1 - np.exp(-28 * t)))
    return np.sin(ph) * np.exp(-t * 10) * np.minimum(1, t / 0.002)

def noise_hit(dur, lo, hi, decay):
    t = np.arange(int(dur * SR)) / SR
    return fft_band(rng.standard_normal(len(t)), lo, hi) * np.exp(-t * decay)

HAT = noise_hit(0.09, 7000, 16000, 55); HAT /= np.abs(HAT).max()
CLAP = noise_hit(0.3, 900, 6000, 16); t_ = np.arange(len(CLAP)) / SR
CLAP *= (1 + 0.9 * (np.sin(2 * np.pi * 70 * t_) > 0) * (t_ < 0.03)); CLAP /= np.abs(CLAP).max()
KICK = kick()

# D  A  Bm  G : root (bass), then the chord from low to high
CH = {'D': (38, [50, 57, 62, 66, 69]), 'A': (33, [52, 57, 61, 64, 69]), 'Bm': (35, [54, 59, 62, 66, 71]), 'G': (31, [50, 55, 59, 62, 69])}
bars = ['D', 'A', 'Bm', 'G'] * 6 + ['D', 'A', 'G', 'A']      # 28 bars, 0 to 56 s
def level(t):       # how full the arrangement is at second t (0 to 5)
    return 0 if t < 6 else 1 if t < 16 else 2 if t < 24 else 3 if t < 34 else 4 if t < 42 else 5 if t < 52 else 3

for b, name in enumerate(bars):
    t0 = b * BAR; lv = level(t0); root, notes = CH[name]
    # pad: brighter as the track builds
    nh = [3, 4, 5, 6, 7, 9][lv]; g = [0.5, 0.55, 0.6, 0.62, 0.64, 0.66][lv]
    for k, m in enumerate(notes):
        for c, (gl, gr) in ((-7, (1.0, 0.35)), (0, (0.7, 0.7)), (7, (0.35, 1.0))):
            x = pad(hz(m), BAR, nh, c) * g * 0.05
            put(L, t0, x, gl); put(R, t0, x, gr); put(WL, t0, x, gl * 0.8); put(WR, t0, x, gr * 0.8)
    # plucked notes: a few at first, then running eighth notes, an octave higher when it is full
    top = [m + 12 for m in notes[1:]]
    if lv == 0: seq = [(0, top[0]), (1.5, top[2]), (3, top[1])]
    else:
        order = [0, 2, 3, 2, 1, 2, 3, 2]
        seq = [(i * 0.5, top[order[i]] + (12 if lv >= 5 and i % 4 == 2 else 0)) for i in range(8)]
    for i, (beat, m) in enumerate(seq):
        x = pluck(hz(m), 0.9, min(1, lv / 5)) * [0.07, 0.06, 0.07, 0.08, 0.085, 0.09][lv]
        pl = 0.75 if i % 2 == 0 else 0.45; at = t0 + beat * BEAT
        put(L, at, x, pl); put(R, at, x, 1.2 - pl); put(WL, at, x, pl * 0.5); put(WR, at, x, (1.2 - pl) * 0.5)
        put(R, at + 0.375, x, 0.30 * pl); put(L, at + 0.75, x, 0.16)            # echo, right then left
    # bass: one long note, then eighth notes when it is full
    if lv >= 2:
        if lv >= 5 and t0 < 52:
            for i in range(8): put(L, t0 + i * 0.25 + 0.0, bass(hz(root), 0.22), 0.16); put(R, t0 + i * 0.25, bass(hz(root), 0.22), 0.16)
        else:
            x = bass(hz(root), BAR - 0.05) * 0.17; put(L, t0, x); put(R, t0, x)
    # drums
    for beat in range(4):
        at = t0 + beat * BEAT
        if lv >= 2 and not (52 <= t0 and beat % 2): put(L, at, KICK, 0.30); put(R, at, KICK, 0.30)
        if lv >= 3 and beat in (1, 3) and t0 < 52: put(L, at, CLAP, 0.085); put(R, at, CLAP, 0.095); put(WL, at, CLAP, 0.03); put(WR, at, CLAP, 0.03)
        if lv >= 4 and t0 < 52:
            for s in range(4 if lv >= 5 else 2):
                step = BEAT / (4 if lv >= 5 else 2); gh = (0.045 if s % 2 == 0 else 0.026) * (1 if lv >= 5 else 0.9)
                put(L, at + s * step, HAT, gh * 0.8); put(R, at + s * step, HAT, gh)

# a breath of rising noise into each new part, and a longer one into the final chord
for at, dur, g in ((22, 2, 0.020), (32, 2, 0.022), (40, 2, 0.026), (53, 3, 0.040)):
    t = np.arange(int(dur * SR)) / SR
    x = fft_band(rng.standard_normal(len(t)), 1500, 12000) * (t / dur) ** 2.2
    put(L, at, x, g); put(R, at, x[::-1].copy() * 0 + x, g * 0.9); put(WL, at, x, g * 0.5); put(WR, at, x, g * 0.5)

# the final chord at 56 s: D with the ninth, wide and bright, left to ring
for m in (38, 50, 57, 62, 66, 69, 74, 76, 81):
    for c, (gl, gr) in ((-8, (1.0, 0.3)), (0, (0.7, 0.7)), (8, (0.3, 1.0))):
        t = np.arange(int(4.0 * SR)) / SR; f = hz(m) * 2 ** (c / 1200)
        x = sum(np.sin(2 * np.pi * f * n * t + n) / n ** 1.5 for n in range(1, 10) if f * n < 9000) * np.minimum(1, t / 0.012) * np.exp(-t * 0.55) * 0.05
        put(L, 56, x, gl); put(R, 56, x, gr); put(WL, 56, x, gl); put(WR, 56, x, gr)
for i, m in enumerate((74, 78, 81, 86)):                           # four rising notes that land on the last line (57 s)
    x = pluck(hz(m), 1.6, 1) * 0.085; at = 56 + i * 0.25
    put(L, at, x, 0.7); put(R, at, x, 0.6); put(WL, at, x, 0.6); put(WR, at, x, 0.6)
put(L, 56, KICK, 0.34); put(R, 56, KICK, 0.34)
cr = noise_hit(3.2, 5000, 15000, 1.6); put(L, 56, cr, 0.030); put(R, 56, cr, 0.027); put(WL, 56, cr, 0.02); put(WR, 56, cr, 0.02)

# pad and bass breathe with the kick (from 16 s), the usual movement of electronic pop
t = np.arange(len(L)) / SR
pump = 1 - 0.28 * np.exp(-((t % BEAT)) * 9) * ((t >= 16) & (t < 52))

# reverb: a 2.2 s tail made of decaying noise, added under the dry sound
irn = int(2.2 * SR); ti = np.arange(irn) / SR
def tail(seed):
    ir = fft_band(np.random.default_rng(seed).standard_normal(irn), 200, 7000) * np.exp(-ti * 2.6); ir[:int(0.012 * SR)] = 0
    return ir / np.sqrt((ir ** 2).sum())
def conv(x, ir):
    n = 1 << int(np.ceil(np.log2(len(x) + len(ir)))); return np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(ir, n), n)[:len(x)]
Lm = L + 0.33 * conv(WL, tail(1)); Rm = R + 0.33 * conv(WR, tail(2))
Lm *= pump; Rm *= pump

out = np.stack([Lm[:N], Rm[:N]], axis=1)
tt = np.arange(N) / SR
out *= (np.minimum(1, tt / 0.6) * np.minimum(1, np.maximum(0, (TOTAL - 0.05 - tt) / 1.6)))[:, None]     # fade in, fade out over the last 1.6 s
peak = np.abs(out).max(); out *= 0.7 / peak
w = wave.open(sys.argv[1] if len(sys.argv) > 1 else 'out/music.wav', 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((out * 32767).astype('<i2').tobytes()); w.close()
rms = lambda a, b: 20 * np.log10(np.sqrt((out[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-12)
print('peak before scaling', round(float(peak), 3), '| RMS dB by part:', {k: round(float(rms(a, b)), 1) for k, (a, b) in {'0-6': (0, 6), '6-16': (6, 16), '16-24': (16, 24), '24-34': (24, 34), '34-42': (34, 42), '42-52': (42, 52), '52-56': (52, 56), '56-60': (56, 60)}.items()})
