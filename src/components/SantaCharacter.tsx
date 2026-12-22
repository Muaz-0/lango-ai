// Santa, drawn in code (no image or video files) so every part can move: he breathes, blinks, tilts his
// head and raises his eyebrows when he listens, looks up when he thinks, and waves. His mouth follows the
// line he is saying: the position of the real audio (speechClock) is mapped onto the letters of the line,
// so vowels open the mouth and m, b and p close it, in time with the voice.
// Everything except the mouth runs on the native thread on phones. With reduced motion on, he stays
// still except for his mouth, which is part of understanding who is talking.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { speechClock } from '@/lib/voice';

const NATIVE = Platform.OS !== 'web';
export type SantaMood = 'idle' | 'speaking' | 'listening' | 'thinking' | 'happy';

// The drawing is 240 x 300; overlays (eyes, brows, mouth, waving arm) are placed in the same units.
const W = 240;
const H = 300;

/** How open the mouth is for one letter: wide vowels open most, lips closed for m, b and p. */
export function openness(ch: string): number {
  const c = ch.toLowerCase();
  if (/[aáàâäoóòôö\u0627]/.test(c)) return 1;
  if (/[eéèêëuúùûü\u0648]/.test(c)) return 0.75;
  if (/[iíìîïy\u064a]/.test(c)) return 0.55;
  if (/[mbp]/.test(c)) return 0.05;
  if (/[fvw]/.test(c)) return 0.2;
  if (/\s/.test(c)) return 0.12;
  if (/[.,!?;:\u060c\u061f]/.test(c)) return 0.05;
  return 0.35;
}

export function SantaCharacter({ mood, line, lineKey, size = 240, reduced = false, waving = false }: {
  mood: SantaMood;
  /** The line he is saying right now, for the mouth. */
  line?: string;
  /** The speech key of that line (from speakAndWait), so the mouth follows the right audio. */
  lineKey?: string;
  size?: number;
  reduced?: boolean;
  waving?: boolean;
}) {
  const k = size / W;
  const [breath] = useState(() => new Animated.Value(0));
  const [blink] = useState(() => new Animated.Value(1));
  const [tilt] = useState(() => new Animated.Value(0));
  const [brow] = useState(() => new Animated.Value(0));
  const [look] = useState(() => new Animated.Value(0));
  const [wave] = useState(() => new Animated.Value(0));
  const [mouth] = useState(() => new Animated.Value(0.1));

  // Breathing.
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      Animated.timing(breath, { toValue: 0, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breath, reduced]);

  // Blinking every few seconds.
  useEffect(() => {
    if (reduced) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        if (!live) return;
        Animated.sequence([
          Animated.timing(blink, { toValue: 0.1, duration: 80, useNativeDriver: NATIVE }),
          Animated.timing(blink, { toValue: 1, duration: 120, useNativeDriver: NATIVE }),
        ]).start(next);
      }, 2200 + Math.random() * 2600);
    };
    next();
    return () => { live = false; clearTimeout(timer); };
  }, [blink, reduced]);

  // Head tilt, eyebrows and gaze follow the mood.
  useEffect(() => {
    const to = (v: Animated.Value, x: number, d = 380) => Animated.timing(v, { toValue: x, duration: reduced ? 0 : d, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    Animated.parallel([
      to(tilt, mood === 'listening' ? 1 : mood === 'thinking' ? -0.6 : 0),
      to(brow, mood === 'listening' ? 1 : mood === 'thinking' ? 0.6 : mood === 'happy' ? 0.4 : 0),
      to(look, mood === 'thinking' ? 1 : 0),
    ]).start();
  }, [mood, tilt, brow, look, reduced]);

  // Waving hello or goodbye.
  useEffect(() => {
    if (!waving || reduced) { wave.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(wave, { toValue: 1, duration: 320, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      Animated.timing(wave, { toValue: 0, duration: 320, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
    ]), { iterations: 3 });
    loop.start();
    return () => loop.stop();
  }, [waving, wave, reduced]);

  // The mouth: every frame, find the letter the voice is on and ease towards its shape.
  const text = useMemo(() => (line || '').replace(/\s+/g, ' '), [line]);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    let cur = 0.1;
    const stop = () => { if (raf.current != null) cancelAnimationFrame(raf.current); raf.current = null; };
    if (mood !== 'speaking' || !text) {
      Animated.timing(mouth, { toValue: mood === 'happy' ? 0.3 : 0.08, duration: 160, useNativeDriver: false }).start();
      return stop;
    }
    const started = Date.now();
    const tick = () => {
      const c = speechClock();
      let target = 0.1;
      if (c && (!lineKey || c.key === lineKey)) {
        // Unknown length (still loading): assume about 14 letters a second.
        const dur = c.duration > 0 ? c.duration : text.length / 14;
        const p = Math.min(0.999, Math.max(0, c.at / dur));
        const i = Math.floor(p * text.length);
        target = (openness(text[i] || ' ') + openness(text[i + 1] || ' ')) / 2;
      } else if (!c && Date.now() - started > 30000) {
        // Nothing has played for half a minute: stop the loop until the next line.
        raf.current = null;
        return;
      }
      const nextVal = cur + (target - cur) * 0.45;
      // Only touch the view when the shape really changes (not while the voice is still loading).
      if (Math.abs(nextVal - cur) > 0.01) { cur = nextVal; mouth.setValue(cur); }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return stop;
  }, [mood, text, lineKey, mouth]);

  const bob = breath.interpolate({ inputRange: [0, 1], outputRange: [0, -3 * k] });
  const rotate = tilt.interpolate({ inputRange: [-1, 1], outputRange: ['-5deg', '6deg'] });
  const browY = brow.interpolate({ inputRange: [0, 1], outputRange: [0, -5 * k] });
  const eyeY = look.interpolate({ inputRange: [0, 1], outputRange: [0, -3 * k] });
  const at = (x: number, y: number, w: number, h: number) => ({ position: 'absolute' as const, left: (x - w / 2) * k, top: (y - h / 2) * k, width: w * k, height: h * k });
  // Inside the head, which starts 28 units down the drawing.
  const atH = (x: number, y: number, w: number, h: number) => at(x, y - 28, w, h);

  return (
    <Animated.View style={{ width: W * k, height: H * k, transform: [{ translateY: bob }] }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* Body and the arm that stays down */}
      <Svg width={W * k} height={H * k} viewBox={`0 0 ${W} ${H}`} style={StyleSheet.absoluteFill}>
        <Path d="M34 300 Q34 196 120 190 Q206 196 206 300 Z" fill="#D62839" />
        <Path d="M50 300 Q48 226 70 210 Q60 250 66 300 Z" fill="#B71F30" />
        <Rect x={110} y={196} width={20} height={104} fill="#FFFFFF" />
        <Rect x={34} y={252} width={172} height={20} fill="#2B2B33" />
        <Rect x={106} y={248} width={28} height={28} rx={4} fill="none" stroke="#F5B400" strokeWidth={5} />
        <Path d="M40 230 Q20 256 30 286 L52 284 Q48 258 60 238 Z" fill="#D62839" />
        <Circle cx={40} cy={288} r={13} fill="#2B2B33" />
      </Svg>

      {/* The waving arm, turning at the shoulder */}
      <Animated.View style={[at(190, 222, 80, 80), { transform: [{ rotate: wave.interpolate({ inputRange: [0, 1], outputRange: ['-8deg', '-38deg'] }) }] }]}>
        <Svg width={80 * k} height={80 * k} viewBox="0 0 80 80">
          <Path d="M8 30 Q40 22 60 8 L70 24 Q46 40 16 50 Z" fill="#D62839" />
          <Circle cx={68} cy={12} r={12} fill="#2B2B33" />
          <Rect x={52} y={14} width={14} height={8} rx={4} fill="#FFFFFF" transform="rotate(-35 59 18)" />
        </Svg>
      </Animated.View>

      {/* The head turns as one piece */}
      <Animated.View style={[at(120, 128, W, 200), { transform: [{ rotate }] }]}>
        <Svg width={W * k} height={200 * k} viewBox="0 28 240 200">
          <G>
            <Circle cx={120} cy={122} r={50} fill="#F6C9A8" />
            <Circle cx={92} cy={138} r={10} fill="#F2A08F" opacity={0.6} />
            <Circle cx={148} cy={138} r={10} fill="#F2A08F" opacity={0.6} />
            <Path d="M66 120 Q56 196 120 222 Q184 196 174 120 Q156 154 120 156 Q84 154 66 120 Z" fill="#FFFFFF" />
            <Path d="M74 130 Q72 180 98 204" stroke="#E9E9EF" strokeWidth={3} fill="none" />
            <Path d="M166 130 Q168 180 142 204" stroke="#E9E9EF" strokeWidth={3} fill="none" />
            <Circle cx={120} cy={134} r={9} fill="#E8957F" />
            <Path d="M64 98 Q78 30 148 34 Q196 40 198 94 Z" fill="#D62839" />
            <Path d="M148 34 Q196 40 198 94 L186 92 Q182 56 150 44 Z" fill="#B71F30" />
            <Rect x={60} y={86} width={120} height={24} rx={12} fill="#FFFFFF" />
            <Circle cx={200} cy={96} r={13} fill="#FFFFFF" />
          </G>
        </Svg>
        {/* Eyebrows */}
        <Animated.View style={[atH(102, 102, 22, 7), styles.brow, { transform: [{ translateY: browY }, { rotate: '-6deg' }] }]} />
        <Animated.View style={[atH(138, 102, 22, 7), styles.brow, { transform: [{ translateY: browY }, { rotate: '6deg' }] }]} />
        {/* Eyes */}
        <Animated.View style={[atH(102, 116, 10, 12), styles.eye, { transform: [{ translateY: eyeY }, { scaleY: blink }] }]} />
        <Animated.View style={[atH(138, 116, 10, 12), styles.eye, { transform: [{ translateY: eyeY }, { scaleY: blink }] }]} />
        {/* Mouth under the moustache */}
        <View style={[atH(120, 163, 30, 22), { alignItems: 'center', justifyContent: 'center' }]}>
          <Animated.View style={[styles.mouth, { width: 26 * k, height: 20 * k, borderRadius: 12 * k, transform: [{ scaleY: mouth }] }]}>
            <View style={[styles.tongue, { width: 14 * k, height: 7 * k, borderRadius: 4 * k }]} />
          </Animated.View>
        </View>
        {/* Moustache, drawn over the top of the mouth */}
        <View style={atH(120, 152, 80, 24)}>
          <Svg width={80 * k} height={24 * k} viewBox="0 0 80 24">
            <Path d="M40 6 Q26 -2 8 8 Q2 16 10 18 Q24 22 40 12 Z" fill="#FFFFFF" />
            <Path d="M40 6 Q54 -2 72 8 Q78 16 70 18 Q56 22 40 12 Z" fill="#FFFFFF" />
            <Path d="M12 14 Q24 16 38 10 M68 14 Q56 16 42 10" stroke="#E9E9EF" strokeWidth={1.5} fill="none" />
          </Svg>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/* The sleigh, the reindeer and the bag, for the goodbye                */
/* ------------------------------------------------------------------ */

export function Bag({ size = 90 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path d="M22 40 Q10 90 50 94 Q90 90 78 40 Z" fill="#8B5A2B" />
      <Path d="M30 44 Q22 82 50 88" stroke="#6E4520" strokeWidth={3} fill="none" />
      <Path d="M24 40 Q50 30 76 40 Q66 26 50 24 Q34 26 24 40 Z" fill="#A86F38" />
      <Rect x={40} y={20} width={20} height={8} rx={3} fill="#F5B400" />
      <Circle cx={66} cy={60} r={5} fill="#F5B400" opacity={0.9} />
      <Circle cx={38} cy={70} r={3.5} fill="#FFFFFF" opacity={0.8} />
    </Svg>
  );
}

export function Sleigh({ width = 220 }: { width?: number }) {
  const h = width * 0.5;
  return (
    <Svg width={width} height={h} viewBox="0 0 220 110">
      <Path d="M30 30 L170 30 Q196 30 196 56 L196 70 Q196 80 186 80 L40 80 Q26 80 24 66 Z" fill="#D62839" />
      <Path d="M30 30 L170 30 Q186 30 192 42 L40 42 Z" fill="#F5B400" />
      <Path d="M16 96 L200 96 Q216 96 214 84" stroke="#F5B400" strokeWidth={6} fill="none" strokeLinecap="round" />
      <Path d="M60 80 L56 96 M150 80 L154 96" stroke="#F5B400" strokeWidth={5} strokeLinecap="round" />
    </Svg>
  );
}

export function Reindeer({ width = 90, lead = false }: { width?: number; lead?: boolean }) {
  return (
    <Svg width={width} height={width * 0.8} viewBox="0 0 100 80">
      <Ellipse cx={46} cy={46} rx={30} ry={14} fill="#9A6538" />
      <Path d="M24 54 L18 76 M34 56 L32 78 M58 56 L62 78 M68 54 L76 74" stroke="#7A4C27" strokeWidth={5} strokeLinecap="round" />
      <Path d="M70 40 Q78 26 86 24" stroke="#9A6538" strokeWidth={10} strokeLinecap="round" />
      <Circle cx={88} cy={22} r={9} fill="#9A6538" />
      <Circle cx={96} cy={24} r={lead ? 4.5 : 3} fill={lead ? '#E5383B' : '#4A2E17'} />
      <Path d="M84 14 L80 2 M80 6 L74 4 M90 14 L94 2 M94 6 L99 4" stroke="#C99A5B" strokeWidth={2.5} strokeLinecap="round" />
      <Circle cx={90} cy={20} r={1.6} fill="#1C2033" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  eye: { backgroundColor: '#1C2033', borderRadius: 6 },
  brow: { backgroundColor: '#FFFFFF', borderRadius: 4, borderWidth: 1, borderColor: '#E3E3EA' },
  mouth: { backgroundColor: '#7A1F2B', overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  tongue: { backgroundColor: '#E2697A', marginBottom: 1 },
});
