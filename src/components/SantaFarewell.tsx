// Santa's farewell, played once when his conversation ends. One clock drives the whole scene, so on phones
// every movement runs on the native thread and a re-render can never restart it:
//   0.0 s  Santa laughs ("Ho! Ho! Ho!") and what he learned appears above him as glowing cards
//   1.5 s  he walks to his bag by the sleigh, and the bag opens and glows
//   3.2 s  what he learned (short summaries, never the transcript) flies into the bag as glowing cards
//          and letters, one by one
//   6.8 s  the bag closes and goes into the sleigh, Santa climbs in
//   8.0 s  the reindeer pull the sleigh up; the camera follows (the hills, mountains and sky move at
//          different speeds for depth) and a trail of light follows the sleigh toward the moon
//  11.2 s  the screen fades to white for the Lango logo
// It is drawn in code (views and SVG): no video, no 3D engine, nothing to download. With reduced motion on,
// the scene is shown still and fades out. Skip is always on screen.
import { memo, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SantaCharacter, Bag, Sleigh, Reindeer } from './SantaCharacter';
import { T, tap } from './ui';
import { colors } from '@/lib/theme';
import { useT } from '@/lib/useT';

const NATIVE = Platform.OS !== 'web';
const END = 12.2;
// The web animates from JavaScript, so it gets a lighter scene: fewer sparks and no blurred shadows.
const SPARKS = NATIVE ? 16 : 8;

export type Insight = { kind: 'goal' | 'challenge' | 'noticed' | 'focus'; text: string };
export const KIND: Record<Insight['kind'], { label: string; icon: keyof typeof Ionicons.glyphMap; color: string }> = {
  goal: { label: 'Goal', icon: 'flag', color: '#FFD36E' },
  challenge: { label: 'Challenge', icon: 'barbell', color: '#FF9BB3' },
  noticed: { label: 'Noticed', icon: 'eye', color: '#9FD8FF' },
  focus: { label: 'Focus', icon: 'compass', color: '#A6F0C6' },
};

type Key = [number, number];
/** A keyframed value on the scene clock (seconds). */
const kf = (clock: Animated.Value, keys: Key[]) =>
  clock.interpolate({ inputRange: keys.map((k) => k[0]), outputRange: keys.map((k) => k[1]), extrapolate: 'clamp' });
const kfDeg = (clock: Animated.Value, keys: Key[]) =>
  clock.interpolate({ inputRange: keys.map((k) => k[0]), outputRange: keys.map((k) => `${k[1]}deg`), extrapolate: 'clamp' });

function useLoop(run: boolean, ms: number) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!run) return;
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: NATIVE }));
    loop.start();
    return () => loop.stop();
  }, [run, ms, v]);
  return v;
}

// Fixed, so the sky looks the same every time.
const STARS = Array.from({ length: 42 }, (_, i) => ({ x: ((i * 61) % 100) / 100, y: ((i * 37) % 62) / 100, r: 0.8 + (i % 3) * 0.6, g: i % 2 }));
const FLAKES = Array.from({ length: 22 }, (_, i) => ({ x: ((i * 47) % 100) / 100, y: ((i * 29) % 100) / 100, r: 1.5 + (i % 4) * 0.8 }));
const CARD_SPOTS: [number, number][] = [[0.05, 0.13], [0.5, 0.19], [0.1, 0.29], [0.53, 0.35], [0.27, 0.45]];

/** A soft round light that fades to nothing at its edge. */
function Glow({ id, size, color }: { id: string; size: number; color: string }) {
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color} stopOpacity="0.75" />
          <Stop offset="0.45" stopColor={color} stopOpacity="0.28" />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
    </Svg>
  );
}

// Memoised: nothing re-renders the scene while it plays, so its animations are set up once.
export const SantaFarewell = memo(function SantaFarewell({ insights, reduced, onDone }: { insights: Insight[]; reduced: boolean; onDone: () => void }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [clock] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(0));
  const running = box.w > 0;
  const twinkle = useLoop(running && !reduced, 2600);
  const snow = useLoop(running && !reduced, 9000);
  const gallop = useLoop(running && !reduced, 420);

  useEffect(() => {
    if (!running) return;
    let done = false;
    const finish = () => { if (!done) { done = true; onDone(); } };
    if (reduced) {
      // A still picture of Santa in his sleigh, then a calm fade. Nothing flies.
      clock.setValue(7.6);
      const a = Animated.timing(fade, { toValue: 1, duration: 900, delay: 1400, easing: Easing.linear, useNativeDriver: NATIVE });
      a.start(({ finished }) => { if (finished) finish(); });
      return () => a.stop();
    }
    const a = Animated.timing(clock, { toValue: END, duration: END * 1000, easing: Easing.linear, useNativeDriver: NATIVE });
    a.start(({ finished }) => { if (finished) finish(); });
    return () => a.stop();
  }, [running, reduced, clock, fade, onDone]);

  const cards = insights.slice(0, 5);
  const letters = useMemo(() => {
    const out: string[] = [];
    for (const c of cards) for (const ch of c.text.replace(/[^\p{L}]/gu, '')) { if (out.length < 10 && !out.includes(ch.toUpperCase())) out.push(ch.toUpperCase()); }
    for (const ch of 'LANGOVICE') if (out.length < 10 && !out.includes(ch)) out.push(ch);
    return out;
  }, [cards]);

  const { w, h } = box;
  const G = h * 0.8;
  const sz = Math.min(w * 0.38, h * 0.27, 200);
  const santaH = sz * 1.25;
  const sleighW = Math.min(w * 0.42, 210);
  const sleighH = sleighW * 0.5;
  const sx = w * 0.36;
  const sTop = G - sleighH * 0.92;
  const rw = sleighW * 0.38;
  const bw = sz * 0.56;
  const bagLeft = sx - bw * 0.62;
  const bagTop = G - bw * 0.92;
  const mouth = { x: bagLeft + bw / 2, y: bagTop + bw * 0.3 };
  const cardW = Math.min(150, w * 0.42);
  const moon = { x: w * 0.8, y: h * 0.15 };

  // The rig (Santa, bag, sleigh, reindeer) takes off together around the sleigh's center.
  const cx = sx + sleighW / 2;
  const cy = G - sleighH * 0.45;
  const farShift = h * 0.06;
  const E = { x: moon.x - cx, y: moon.y + farShift - cy };
  const path: { t: number; x: number; y: number; s: number }[] = [
    { t: 8.0, x: 0, y: 0, s: 1 },
    { t: 8.6, x: w * 0.05, y: -h * 0.03, s: 1 },
    { t: 9.4, x: w * 0.16, y: -h * 0.18, s: 0.78 },
    { t: 10.2, x: E.x * 0.55, y: E.y * 0.58, s: 0.42 },
    { t: 11.0, x: E.x * 0.93, y: E.y * 0.93, s: 0.12 },
    { t: 11.4, x: E.x, y: E.y, s: 0.04 },
  ];

  // Santa: laugh in place, walk to the bag, then climb into the sleigh.
  const santaLeft = w * 0.0;
  const santaTop = G - santaH + sz * 0.04;
  const seat = { x: sx + sleighW * 0.56, bottom: sTop + sleighH * 0.55, s: 0.62 };
  const walkX = w * 0.07;
  const climb = { x: seat.x - (santaLeft + sz / 2), y: seat.bottom - (santaH * seat.s) / 2 - (santaTop + santaH / 2) };
  const bagIn = { x: sx + sleighW * 0.22 - (bagLeft + bw / 2), y: sTop - bw * 0.25 - (bagTop + bw / 2) };

  const rel = (x: number, y: number) => ({ left: x - cx, top: y - cy });
  const P = (keys: (p: (typeof path)[number]) => number, lag = 0) => kf(clock, path.map((p) => [p.t + lag, keys(p)] as Key));

  return (
    <View style={{ flex: 1, backgroundColor: '#0B1030' }} onLayout={(e: LayoutChangeEvent) => { const { width, height } = e.nativeEvent.layout; setBox((b) => (b.w === width && b.h === height ? b : { w: width, h: height })); }}>
      {running ? (
        <View style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {/* Sky */}
          <LinearGradient colors={['#3A0716', '#8E1238', '#C81E4C', '#EC2D5E']} locations={[0, 0.45, 0.8, 1]} style={StyleSheet.absoluteFill} />

          {/* Far layer: stars and the moon. Moves least when the camera tilts up. */}
          <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: kf(clock, [[8.4, 0], [10.6, farShift]]) }] }]}>
            {[0, 1].map((g) => (
              <Animated.View key={g} style={[StyleSheet.absoluteFill, { opacity: twinkle.interpolate({ inputRange: [0, 0.5, 1], outputRange: g ? [0.35, 1, 0.35] : [1, 0.35, 1] }) }]}>
                {STARS.filter((s) => s.g === g).map((s, i) => (
                  <View key={i} style={{ position: 'absolute', left: s.x * w, top: s.y * h, width: s.r * 2, height: s.r * 2, borderRadius: s.r, backgroundColor: '#FFFFFF' }} />
                ))}
              </Animated.View>
            ))}
            <View style={{ position: 'absolute', left: moon.x - 90, top: moon.y - 90 }}>
              <Svg width={180} height={180}>
                <Defs>
                  <RadialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
                    <Stop offset="0" stopColor="#FFF6D8" stopOpacity="0.55" />
                    <Stop offset="1" stopColor="#FFF6D8" stopOpacity="0" />
                  </RadialGradient>
                </Defs>
                <Circle cx={90} cy={90} r={90} fill="url(#moonGlow)" />
                <Circle cx={90} cy={90} r={30} fill="#FFF4D0" />
                <Circle cx={80} cy={84} r={5} fill="#F1E2B4" />
                <Circle cx={98} cy={98} r={3.5} fill="#F1E2B4" />
              </Svg>
            </View>
          </Animated.View>

          {/* Middle layer: mountains. */}
          <Animated.View style={[styles.layer, { top: G - h * 0.22, height: h * 0.6, transform: [{ translateY: kf(clock, [[8.4, 0], [10.6, h * 0.2]]) }] }]}>
            <Svg width={w} height={h * 0.6} viewBox="0 0 400 240" preserveAspectRatio="none">
              <Path d="M0 120 L60 60 L110 100 L170 30 L240 105 L300 50 L360 95 L400 70 L400 240 L0 240 Z" fill="#5A0F4A" />
              <Path d="M170 30 L190 52 L178 50 L170 60 L160 48 L150 50 Z M300 50 L318 68 L306 66 L298 74 L290 64 L284 66 Z" fill="#DDE3F5" opacity={0.85} />
            </Svg>
          </Animated.View>

          {/* Near layer: snowy hills and trees. Moves most. */}
          <Animated.View style={[styles.layer, { top: G - h * 0.06, height: h * 0.6, transform: [{ translateY: kf(clock, [[8.4, 0], [10.6, h * 0.42]]) }] }]}>
            <Svg width={w} height={h * 0.6} viewBox="0 0 400 240" preserveAspectRatio="none">
              <Path d="M0 30 Q100 0 200 22 T400 18 L400 240 L0 240 Z" fill="#C9D3EE" />
              <Path d="M0 44 Q120 18 230 40 T400 36 L400 240 L0 240 Z" fill="#EEF2FB" />
              {[20, 52, 350, 378].map((x, i) => (
                <Path key={i} d={`M${x} ${36 - (i % 2) * 6} l12 -34 l12 34 Z`} fill="#4A0C3C" />
              ))}
            </Svg>
          </Animated.View>

          {/* The rig. A zero-size view at the sleigh's center, so scaling happens around the sleigh. */}
          <Animated.View
            style={{
              position: 'absolute', left: cx, top: cy, width: 0, height: 0,
              opacity: kf(clock, [[11.1, 1], [11.45, 0]]),
              transform: [{ translateX: P((p) => p.x) }, { translateY: P((p) => p.y) }, { rotate: kfDeg(clock, [[8.6, 0], [9.0, -10], [10.2, -14], [11.4, -8]]) }, { scale: P((p) => p.s) }],
            }}
          >
            {/* Warm light from the sleigh, stronger as it takes off. */}
            <Animated.View style={{ position: 'absolute', left: -sleighW * 0.9, top: -sleighW * 0.9, opacity: kf(clock, [[7.6, 0], [8.4, 0.7], [11, 1]]) }}>
              <Glow id="sleighGlow" size={sleighW * 1.8} color="#FFD98A" />
            </Animated.View>

            {/* Santa */}
            <Animated.View
              style={{
                position: 'absolute', ...rel(santaLeft, santaTop),
                transform: [
                  { translateX: kf(clock, [[1.5, 0], [2.8, walkX], [7.3, walkX], [8.0, climb.x]]) },
                  { translateY: kf(clock, [
                    [0, 0], [0.2, -14], [0.4, 0], [0.6, -11], [0.8, 0], [1.0, -8], [1.2, 0],
                    [1.6, -5], [1.8, 0], [2.0, -5], [2.2, 0], [2.4, -5], [2.6, 0],
                    [7.3, 0], [7.65, climb.y - santaH * 0.35], [8.0, climb.y],
                  ]) },
                  { scale: kf(clock, [[1.5, 1], [2.8, 0.94], [7.3, 0.94], [8.0, seat.s]]) },
                ],
              }}
            >
              <SantaCharacter mood="happy" size={sz} reduced={reduced} waving />
            </Animated.View>

            {/* Laugh */}
            {['Ho!', 'Ho!', 'Ho!'].map((x, k) => (
              <Animated.View
                key={k}
                style={[styles.ho, {
                  ...rel(santaLeft + sz * (0.55 + k * 0.28), santaTop - 8 - k * 18),
                  opacity: kf(clock, [[0.1 + k * 0.35, 0], [0.25 + k * 0.35, 1], [1.5, 1], [1.8, 0]]),
                  transform: [{ scale: kf(clock, [[0.1 + k * 0.35, 0.3], [0.3 + k * 0.35, 1.15], [0.4 + k * 0.35, 1]]) }, { rotate: `${-8 + k * 8}deg` }],
                }]}
              >
                <T w="extrabold" size={16} color={colors.white}>{t(x)}</T>
              </Animated.View>
            ))}

            {/* The bag: it opens, glows, takes in each card, closes and goes into the sleigh. */}
            <Animated.View
              style={{
                position: 'absolute', ...rel(bagLeft, bagTop),
                transform: [
                  { translateX: kf(clock, [[7.0, 0], [7.5, bagIn.x]]) },
                  { translateY: kf(clock, [[7.0, 0], [7.25, bagIn.y - 40], [7.5, bagIn.y]]) },
                  { scale: kf(clock, [[3.2, 1], ...cards.flatMap((_, k): Key[] => [[4.15 + k * 0.6, 1], [4.25 + k * 0.6, 1.08], [4.45 + k * 0.6, 1]]), [7.0, 1], [7.5, 0.8]]) },
                ],
              }}
            >
              <Animated.View style={{ position: 'absolute', left: -bw * 0.6, top: -bw * 0.8, opacity: kf(clock, [[2.8, 0], [3.2, 0.8], [6.6, 1], [6.9, 0]]) }}>
                <Glow id="bagGlow" size={bw * 2.2} color="#FFC94A" />
              </Animated.View>
              <Bag size={bw} />
              {/* The open mouth of the bag, lit from inside. */}
              <Animated.View style={{ position: 'absolute', left: bw * 0.2, top: bw * 0.2, transform: [{ scaleY: kf(clock, [[2.8, 0], [3.2, 1], [6.6, 1], [6.9, 0]]) }] }}>
                <Svg width={bw * 0.6} height={bw * 0.24}>
                  <Ellipse cx={bw * 0.3} cy={bw * 0.12} rx={bw * 0.29} ry={bw * 0.11} fill="#3A2110" />
                  <Ellipse cx={bw * 0.3} cy={bw * 0.13} rx={bw * 0.2} ry={bw * 0.06} fill="#FFD36E" opacity={0.9} />
                </Svg>
              </Animated.View>
            </Animated.View>

            {/* Sleigh, with a small shake before it lifts. */}
            <Animated.View style={{ position: 'absolute', ...rel(sx, sTop), transform: [{ translateY: kf(clock, [[7.8, 0], [7.9, -2], [8.0, 1], [8.1, -2], [8.2, 0]]) }] }}>
              <Sleigh width={sleighW} />
            </Animated.View>

            {/* Reins and reindeer. They start running just before take-off. */}
            <View style={[styles.rein, { ...rel(sx + sleighW * 0.9, sTop + sleighH * 0.3), width: rw * 1.2 }]} />
            {[0, 1].map((k) => (
              <Animated.View
                key={k}
                style={{
                  position: 'absolute',
                  ...rel(sx + sleighW * (k ? 0.95 : 0.9) + rw * (k ? 0.45 : 0), G - rw * 0.8 - (k ? 6 : -2)),
                  transform: [{ translateY: Animated.multiply(gallop.interpolate({ inputRange: [0, 0.5, 1], outputRange: k ? [0, -5, 0] : [-5, 0, -5] }), kf(clock, [[7.4, 0], [7.9, 1]])) }],
                }}
              >
                <Reindeer width={rw} lead={k === 1} />
              </Animated.View>
            ))}
          </Animated.View>

          {/* The trail of light behind the sleigh. Each spark follows the same path a little later. */}
          {Array.from({ length: SPARKS }, (_, j) => {
            const lag = 0.05 + j * (NATIVE ? 0.055 : 0.11);
            const ox = -sleighW * 0.45;
            const oy = sleighH * 0.35;
            return (
              <Animated.View
                key={j}
                style={[styles.spark, {
                  left: cx - 4, top: cy - 4,
                  backgroundColor: j % 3 === 0 ? '#FFE9A8' : '#FFFFFF',
                  opacity: kf(clock, [[8.3 + lag, 0], [8.45 + lag, 1 - (j / SPARKS) * 0.7], [11.2 + lag, 0.5], [11.6 + lag, 0]]),
                  transform: [
                    { translateX: kf(clock, path.map((p) => [p.t + lag, p.x + ox * p.s] as Key)) },
                    { translateY: kf(clock, path.map((p) => [p.t + lag, p.y + oy * p.s] as Key)) },
                    { scale: kf(clock, path.map((p) => [p.t + lag, Math.max(0.15, p.s * (1.3 - (j / SPARKS) * 0.8))] as Key)) },
                  ],
                }]}
              />
            );
          })}

          {/* Glowing letters, then the cards: what Santa learned, flying into the bag one by one. */}
          {letters.map((ch, j) => {
            const x0 = ((j * 71) % 86) / 100 * w + w * 0.05;
            const y0 = h * (0.1 + ((j * 23) % 40) / 100);
            const t0 = 3.4 + j * 0.28;
            return (
              <Animated.View
                key={`l${j}`}
                style={[styles.letter, {
                  left: x0, top: y0,
                  opacity: kf(clock, [[1 + j * 0.08, 0], [1.5 + j * 0.08, 0.9], [t0 + 0.7, 0.9], [t0 + 0.95, 0]]),
                  transform: [
                    { translateX: kf(clock, [[t0, 0], [t0 + 0.95, mouth.x - x0]]) },
                    { translateY: kf(clock, [[t0, 0], [t0 + 0.45, (mouth.y - y0) * 0.4 - 50], [t0 + 0.95, mouth.y - y0]]) },
                    { scale: kf(clock, [[t0, 1], [t0 + 0.95, 0.3]]) },
                  ],
                }]}
              >
                <T w="extrabold" size={18} color="#FFE7A0" style={styles.glowText}>{ch}</T>
              </Animated.View>
            );
          })}
          {cards.map((c, k) => {
            const [fx, fy] = CARD_SPOTS[k];
            const left = Math.min(fx * w, w - cardW - 8);
            const top = fy * h;
            const t0 = 3.2 + k * 0.6;
            const dx = mouth.x - (left + cardW / 2);
            const dy = mouth.y - (top + 24);
            const kind = KIND[c.kind];
            return (
              <Animated.View
                key={`c${k}`}
                style={[styles.card, {
                  left, top, width: cardW, borderColor: kind.color,
                  opacity: kf(clock, [[0.5 + k * 0.15, 0], [1.2 + k * 0.15, 1], [t0 + 0.8, 1], [t0 + 1.0, 0]]),
                  transform: [
                    { translateX: kf(clock, [[t0, 0], [t0 + 0.5, dx * 0.45], [t0 + 1.0, dx]]) },
                    { translateY: kf(clock, [[0.5 + k * 0.15, 26], [1.3 + k * 0.15, 0], [t0, 0], [t0 + 0.5, dy * 0.35 - 70], [t0 + 1.0, dy]]) },
                    { rotate: kfDeg(clock, [[t0, 0], [t0 + 0.5, k % 2 ? 12 : -12], [t0 + 1.0, k % 2 ? 40 : -40]]) },
                    { scale: kf(clock, [[0.5 + k * 0.15, 0.6], [1.3 + k * 0.15, 1], [t0, 1], [t0 + 0.5, 0.72], [t0 + 1.0, 0.12]]) },
                  ],
                }]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Ionicons name={kind.icon} size={11} color={kind.color} />
                  <T w="bold" size={10} color={kind.color}>{t(kind.label).toUpperCase()}</T>
                </View>
                <T w="semibold" size={12} color={colors.white} numberOfLines={2} content>{c.text}</T>
              </Animated.View>
            );
          })}

          {/* Falling snow in front of everything. */}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ translateY: snow.interpolate({ inputRange: [0, 1], outputRange: [-h * 0.15, h * 0.15] }) }] }]}>
            {FLAKES.map((f, i) => <View key={i} style={{ position: 'absolute', left: f.x * w, top: f.y * h, width: f.r * 2, height: f.r * 2, borderRadius: f.r, backgroundColor: 'rgba(255,255,255,0.75)' }} />)}
          </Animated.View>

          {/* Soft dark edges, like a lens. */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={w} height={h}>
              <Defs>
                <RadialGradient id="vignette" cx="50%" cy="50%" r="75%">
                  <Stop offset="0.6" stopColor="#000000" stopOpacity="0" />
                  <Stop offset="1" stopColor="#000000" stopOpacity="0.45" />
                </RadialGradient>
              </Defs>
              <Path d={`M0 0 H${w} V${h} H0 Z`} fill="url(#vignette)" />
            </Svg>
          </View>

          {/* Fade to a clean white screen for the logo. */}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF', opacity: reduced ? fade : kf(clock, [[11.3, 0], [12.1, 1]]) }]} />
        </View>
      ) : null}

      {/* What is happening, for everyone, and the way out. */}
      {running ? (
        <>
          <Animated.View style={[styles.caption, { top: insets.top + 60, opacity: kf(clock, [[2.8, 0], [3.2, 1], [6.6, 1], [6.9, 0]]) }]}>
            <T w="semibold" size={15} color={colors.white} style={{ textAlign: 'center' }}>{t('Santa is packing what he learned...')}</T>
          </Animated.View>
          <Animated.View style={[styles.caption, { top: insets.top + 60, opacity: kf(clock, [[8.2, 0], [8.5, 1], [10.4, 1], [10.8, 0]]) }]}>
            <T w="semibold" size={15} color={colors.white} style={{ textAlign: 'center' }}>{t('Off he goes!')}</T>
          </Animated.View>
        </>
      ) : null}
      <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <View />
        <Pressable onPress={() => { tap(); clock.stopAnimation(); onDone(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Skip')} style={styles.skip}>
          <T w="semibold" size={14} color={colors.white}>{t('Skip')}</T>
          <Ionicons name="play-skip-forward" size={14} color={colors.white} />
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0 },
  ho: { position: 'absolute', backgroundColor: '#D62839', borderRadius: 14, paddingHorizontal: 9, paddingVertical: 2 },
  rein: { position: 'absolute', height: 2, backgroundColor: '#F5B400', opacity: 0.85 },
  spark: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  letter: { position: 'absolute' },
  glowText: NATIVE ? { textShadowColor: '#FFC94A', textShadowRadius: 10, textShadowOffset: { width: 0, height: 0 } } : {},
  card: { position: 'absolute', borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 7, gap: 2, backgroundColor: 'rgba(20,24,64,0.82)', ...Platform.select({ web: {}, default: { shadowColor: '#FFD36E', shadowOpacity: 0.6, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } } }) },
  caption: { position: 'absolute', left: 24, right: 24, alignItems: 'center' },
  top: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20 },
  skip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
});
