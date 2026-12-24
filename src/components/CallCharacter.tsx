// The person on a rehearsal call, drawn in code (no image, video or 3D files) from the look the learner
// described (src/lib/look.ts). Like Santa, every part can move: they breathe, blink, tilt their head when
// they listen and look up when they think, and the mouth follows the real audio of the line being said
// (speechClock). It is a cartoon of an AI role, never a picture of a real person.
// Everything except the mouth runs on the native thread on phones. With reduced motion on, only the mouth moves.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { speechClock } from '@/lib/voice';
import type { Look } from '@/lib/look';

// Everything a screen needs to show a face comes from this one file (see `useFace` in the screens).
export { fullLook } from '@/lib/look';
/** The wall behind the person, by what they wear. */
export const ROOM: Record<Look['outfit'], [string, string]> = { suit: ['#C9D4F2', '#8E9DD6'], shirt: ['#FBD9C6', '#F0A98F'], casual: ['#FCE7A8', '#F4B95F'] };

const NATIVE = Platform.OS !== 'web';
export type CallMood = 'idle' | 'speaking' | 'listening' | 'thinking';

// The drawing is 240 x 280; overlays (eyes, brows, mouth) are placed in the same units.
const W = 240;
const H = 280;
const SKIN = ['#FBDCC4', '#F1C6A2', '#D9A27A', '#B07A52', '#7C4F33'];
const SKIN_SHADE = ['#EDBFA3', '#DDA982', '#BE865F', '#93603D', '#5F3A24'];
const HAIR_FILL: Record<Look['hairColor'], [string, string]> = {
  black: ['#2B2833', '#15131A'], brown: ['#6B4630', '#43291A'], blond: ['#E5C27C', '#C39A4E'],
  red: ['#C8633A', '#96421F'], grey: ['#A9ABB5', '#7F818C'], white: ['#F1F1F5', '#CFCFD9'],
};
const SCARF: [string, string] = ['#7383E0', '#4C5BB8'];
const OUTFIT_FILL: Record<Look['outfit'], [string, string]> = { suit: ['#3A4163', '#1E2238'], shirt: ['#5C8BF5', '#3563D6'], casual: ['#45C596', '#2A9C72'] };

/** How open the mouth is for one letter: wide vowels open most, lips closed for m, b and p. */
function openness(ch: string): number {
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

export function CallCharacter({ look, gender, mood = 'idle', line, lineKey, size = 240, reduced = false }: {
  look: Look;
  /** From the voice chosen for the person: only decides a tie on a suit. */
  gender: 'female' | 'male';
  mood?: CallMood;
  /** The line being said right now, for the mouth. */
  line?: string;
  /** The speech key of that line (from speakAndWait), so the mouth follows the right audio. */
  lineKey?: string;
  size?: number;
  reduced?: boolean;
}) {
  const k = size / W;
  const [breath] = useState(() => new Animated.Value(0));
  const [blink] = useState(() => new Animated.Value(1));
  const [tilt] = useState(() => new Animated.Value(0));
  const [brow] = useState(() => new Animated.Value(0));
  const [gaze] = useState(() => new Animated.Value(0));
  const [mouth] = useState(() => new Animated.Value(0.08));

  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      Animated.timing(breath, { toValue: 0, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breath, reduced]);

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
      }, 2400 + Math.random() * 2600);
    };
    next();
    return () => { live = false; clearTimeout(timer); };
  }, [blink, reduced]);

  useEffect(() => {
    const to = (v: Animated.Value, x: number) => Animated.timing(v, { toValue: x, duration: reduced ? 0 : 380, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    Animated.parallel([
      to(tilt, mood === 'listening' ? 1 : mood === 'thinking' ? -0.6 : 0),
      to(brow, mood === 'listening' ? 1 : mood === 'thinking' ? 0.6 : 0),
      to(gaze, mood === 'thinking' ? 1 : 0),
    ]).start();
  }, [mood, tilt, brow, gaze, reduced]);

  // The mouth: every frame, find the letter the voice is on and ease towards its shape.
  const text = useMemo(() => (line || '').replace(/\s+/g, ' '), [line]);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    let cur = 0.08;
    const stop = () => { if (raf.current != null) cancelAnimationFrame(raf.current); raf.current = null; };
    if (mood !== 'speaking' || !text) {
      Animated.timing(mouth, { toValue: 0.08, duration: 160, useNativeDriver: false }).start();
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

  const skin = SKIN[look.skin - 1];
  const shade = SKIN_SHADE[look.skin - 1];
  const scarf = look.hair === 'scarf';
  const [hairA, hairB] = scarf ? SCARF : HAIR_FILL[look.hairColor];
  const browColor = scarf || look.hair === 'bald' ? '#3D2E28' : look.hairColor === 'blond' ? '#A9823F' : look.hairColor === 'white' ? '#B9BAC4' : hairB;
  const [clothA, clothB] = OUTFIT_FILL[look.outfit];
  const id = `cc${look.skin}${look.hairColor}${look.hair}${look.outfit}`;
  const browTilt = look.mood === 'serious' ? 9 : look.mood === 'friendly' ? -6 : 0;
  const smile = look.mood === 'friendly' ? 'M103 147 Q120 163 137 147' : look.mood === 'serious' ? 'M106 153 Q120 150 134 153' : 'M105 150 Q120 157 135 150';

  const bob = breath.interpolate({ inputRange: [0, 1], outputRange: [0, -3 * k] });
  const rotate = tilt.interpolate({ inputRange: [-1, 1], outputRange: ['-4deg', '5deg'] });
  const browY = brow.interpolate({ inputRange: [0, 1], outputRange: [0, -4 * k] });
  const eyeY = gaze.interpolate({ inputRange: [0, 1], outputRange: [0, -3 * k] });
  const closed = mouth.interpolate({ inputRange: [0.08, 0.2], outputRange: [1, 0], extrapolate: 'clamp' });
  const open = mouth.interpolate({ inputRange: [0.08, 0.2], outputRange: [0, 1], extrapolate: 'clamp' });
  const at = (x: number, y: number, w: number, h: number) => ({ position: 'absolute' as const, left: (x - w / 2) * k, top: (y - h / 2) * k, width: w * k, height: h * k });

  return (
    <Animated.View style={{ width: W * k, height: H * k, transform: [{ translateY: bob }] }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* Shoulders and clothes */}
      <Svg width={W * k} height={H * k} viewBox={`0 0 ${W} ${H}`} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={clothA} />
            <Stop offset="1" stopColor={clothB} />
          </LinearGradient>
        </Defs>
        {look.hair === 'long' ? <Path d="M56 112 Q50 40 120 38 Q190 40 184 112 L190 206 Q164 222 152 196 L88 196 Q76 222 50 206 Z" fill={hairB} /> : null}
        {scarf ? <Path d="M54 118 Q48 36 120 34 Q192 36 186 118 Q194 196 166 226 L74 226 Q46 196 54 118 Z" fill={hairB} /> : null}
        <Rect x={101} y={160} width={38} height={52} rx={14} fill={shade} />
        <Path d="M20 280 Q22 216 86 202 L154 202 Q218 216 220 280 Z" fill={`url(#${id}c)`} />
        {look.outfit === 'suit' ? (
          <G>
            <Path d="M98 202 L120 242 L142 202 Z" fill="#FFFFFF" />
            {gender === 'male' ? <Path d="M115 208 L125 208 L129 250 L120 264 L111 250 Z" fill="#EC2D5E" /> : null}
            <Path d="M98 202 L120 242 L100 262 L82 214 Z" fill={clothA} />
            <Path d="M142 202 L120 242 L140 262 L158 214 Z" fill={clothA} />
          </G>
        ) : look.outfit === 'shirt' ? (
          <G>
            <Path d="M100 202 L120 226 L140 202 Z" fill={skin} />
            <Path d="M96 200 L120 228 L104 240 L84 208 Z" fill="#FFFFFF" opacity={0.92} />
            <Path d="M144 200 L120 228 L136 240 L156 208 Z" fill="#FFFFFF" opacity={0.92} />
          </G>
        ) : (
          <Path d="M94 202 Q120 226 146 202 Q120 214 94 202 Z" fill={clothB} />
        )}
        {scarf ? <Path d="M78 200 Q120 236 162 200 Q150 226 120 230 Q90 226 78 200 Z" fill={hairA} /> : null}
      </Svg>

      {/* The head turns as one piece */}
      <Animated.View style={[at(120, 110, W, 220), { transform: [{ rotate }] }]}>
        <Svg width={W * k} height={220 * k} viewBox="0 0 240 220">
          <Defs>
            <RadialGradient id={`${id}f`} cx="42%" cy="34%" r="75%">
              <Stop offset="0" stopColor={skin} />
              <Stop offset="1" stopColor={shade} />
            </RadialGradient>
            <LinearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={hairA} />
              <Stop offset="1" stopColor={hairB} />
            </LinearGradient>
          </Defs>
          {look.hair === 'bun' ? <Circle cx={120} cy={42} r={22} fill={`url(#${id}h)`} /> : null}
          {scarf ? null : (
            <G>
              <Ellipse cx={64} cy={122} rx={9} ry={13} fill={shade} />
              <Ellipse cx={176} cy={122} rx={9} ry={13} fill={shade} />
            </G>
          )}
          <Ellipse cx={120} cy={116} rx={55} ry={63} fill={`url(#${id}f)`} />
          {look.mood === 'serious' ? null : (
            <G>
              <Circle cx={86} cy={138} r={11} fill="#F2877E" opacity={0.28} />
              <Circle cx={154} cy={138} r={11} fill="#F2877E" opacity={0.28} />
            </G>
          )}
          <Path d="M115 126 Q119 138 127 132" stroke={shade} strokeWidth={3.5} fill="none" strokeLinecap="round" />
          {look.age === 'older' ? (
            <G stroke={shade} strokeWidth={2} fill="none" strokeLinecap="round" opacity={0.9}>
              <Path d="M98 84 Q120 79 142 84" />
              <Path d="M92 142 Q89 150 93 158" />
              <Path d="M148 142 Q151 150 147 158" />
            </G>
          ) : null}
          {look.beard === 'short' ? <Path d="M67 128 Q70 180 120 181 Q170 180 173 128 Q164 160 138 142 Q120 138 102 142 Q76 160 67 128 Z" fill={hairB} opacity={0.42} /> : null}
          {look.beard === 'full' ? <Path d="M65 122 Q62 190 120 198 Q178 190 175 122 Q166 152 140 140 Q120 134 100 140 Q74 152 65 122 Z" fill={`url(#${id}h)`} /> : null}
          {look.hair === 'short' ? <Path d="M64 112 Q56 48 120 46 Q184 48 176 112 Q170 84 150 72 Q112 86 82 72 Q68 86 64 112 Z" fill={`url(#${id}h)`} /> : null}
          {look.hair === 'long' || look.hair === 'bun' ? <Path d="M63 118 Q54 46 120 44 Q186 46 177 118 Q172 82 142 66 Q116 92 76 92 Q66 100 63 118 Z" fill={`url(#${id}h)`} /> : null}
          {look.hair === 'curly' ? (
            <G fill={`url(#${id}h)`}>
              {[[68, 96], [72, 72], [90, 54], [112, 46], [136, 46], [156, 56], [170, 74], [173, 98], [120, 60], [98, 68], [144, 68]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={17} />)}
            </G>
          ) : null}
          {look.hair === 'bald' ? (
            <G>
              <Path d="M64 110 Q62 92 70 84 Q70 100 68 116 Z" fill={hairB} />
              <Path d="M176 110 Q178 92 170 84 Q170 100 172 116 Z" fill={hairB} />
              <Ellipse cx={102} cy={72} rx={16} ry={8} fill="#FFFFFF" opacity={0.22} />
            </G>
          ) : null}
          {scarf ? <Path fillRule="evenodd" d="M56 118 Q50 40 120 38 Q190 40 184 118 Q188 184 120 190 Q52 184 56 118 Z M120 66 Q76 66 76 122 Q76 176 120 178 Q164 176 164 122 Q164 66 120 66 Z" fill={`url(#${id}h)`} /> : null}
        </Svg>
        {/* Eyebrows */}
        <Animated.View style={[at(99, 99, 24, 5.5), { backgroundColor: browColor, borderRadius: 3 * k, transform: [{ translateY: browY }, { rotate: `${browTilt}deg` }] }]} />
        <Animated.View style={[at(141, 99, 24, 5.5), { backgroundColor: browColor, borderRadius: 3 * k, transform: [{ translateY: browY }, { rotate: `${-browTilt}deg` }] }]} />
        {/* Eyes */}
        {[99, 141].map((x) => (
          <Animated.View key={x} style={[at(x, 116, 19, 16), styles.eye, { borderRadius: 9 * k, transform: [{ scaleY: blink }] }]}>
            <Animated.View style={{ width: 10 * k, height: 10 * k, borderRadius: 5 * k, backgroundColor: '#2A2233', transform: [{ translateY: eyeY }] }}>
              <View style={{ position: 'absolute', top: 1.5 * k, left: 5.5 * k, width: 3 * k, height: 3 * k, borderRadius: 2 * k, backgroundColor: '#FFFFFF' }} />
            </Animated.View>
          </Animated.View>
        ))}
        {/* The mouth at rest, and open while a line is said */}
        <Animated.View style={[at(120, 150, 44, 24), { opacity: closed }]}>
          <Svg width={44 * k} height={24 * k} viewBox="98 138 44 24">
            <Path d={smile} stroke="#8A2F3A" strokeWidth={3.6} fill="none" strokeLinecap="round" />
          </Svg>
        </Animated.View>
        <Animated.View style={[at(120, 152, 30, 22), { alignItems: 'center', justifyContent: 'center', opacity: open }]}>
          <Animated.View style={[styles.mouth, { width: 26 * k, height: 20 * k, borderRadius: 11 * k, transform: [{ scaleY: mouth }] }]}>
            <View style={[styles.tongue, { width: 14 * k, height: 7 * k, borderRadius: 4 * k }]} />
          </Animated.View>
        </Animated.View>
        {look.glasses ? (
          <View style={at(120, 116, 110, 34)}>
            <Svg width={110 * k} height={34 * k} viewBox="65 99 110 34">
              <Rect x={81} y={102} width={36} height={28} rx={11} fill="#FFFFFF" fillOpacity={0.12} stroke="#22232E" strokeWidth={3.2} />
              <Rect x={123} y={102} width={36} height={28} rx={11} fill="#FFFFFF" fillOpacity={0.12} stroke="#22232E" strokeWidth={3.2} />
              <Path d="M117 113 Q120 110 123 113 M81 112 L68 108 M159 112 L172 108" stroke="#22232E" strokeWidth={3.2} fill="none" strokeLinecap="round" />
            </Svg>
          </View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  eye: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  mouth: { backgroundColor: '#7A1F2B', overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  tongue: { backgroundColor: '#E2697A', marginBottom: 1 },
});
