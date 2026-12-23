// The three everyday moments shown on the first intro page, before the example analysis: a meeting where
// everyone knows Lango is on, a talk with a friend in the park, and a sales call with a customer. They say
// one thing: the Live Coach listens to the conversations of your day, not only to a take you start in the app.
// Each one is a small drawn picture (SVG, so it is sharp on every screen; no image files, no video) with a
// few moving parts on top: who is talking, and the phone with Lango on. Only what the app really does is
// shown: Lango is turned on by the person, a sign says it is listening, and on a phone call it hears the
// person's own side. Everything that moves is an Animated value. The page marks them as examples.
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient as Grad, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { T } from './ui';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';

const NATIVE = Platform.OS !== 'web';
export type SceneKey = 'meeting' | 'friend' | 'call';
export const SCENES: { key: SceneKey; icon: keyof typeof Ionicons.glyphMap; title: string }[] = [
  { key: 'meeting', icon: 'videocam', title: 'In your meetings' },
  { key: 'friend', icon: 'leaf', title: 'With a friend' },
  { key: 'call', icon: 'call', title: 'On a call with a customer' },
];

function useLoop(run: boolean, duration: number) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!run) { v.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: NATIVE }));
    loop.start();
    return () => loop.stop();
  }, [run, duration, v]);
  return v;
}


const INK = '#171B34';
type HairCut = 'short' | 'long' | 'bun' | 'curly';

/**
 * One person in a picture, from the chest up, with a face. Drawn around the middle of the head, so `x`
 * and `y` say where the head is. `talk` opens the mouth. A headset or a phone at the ear says what they do.
 */
function Person({ x, y, s = 1, skin = '#F5C9A6', hair = '#3A2A22', cut = 'short', top, talk, headset, phone }: {
  x: number; y: number; s?: number; skin?: string; hair?: string; cut?: HairCut; top: string; talk?: boolean; headset?: boolean; phone?: boolean;
}) {
  return (
    <G transform={`translate(${x} ${y}) scale(${s})`}>
      {cut === 'long' ? <Path d="M-13 -3 C-17 8 -15 17 -11 21 L11 21 C15 17 17 8 13 -3 Z" fill={hair} /> : null}
      <Path d="M-22 44 C-22 25 -12 18 0 18 C12 18 22 25 22 44 Z" fill={top} />
      <Path d="M-6 18 C-3 22 3 22 6 18 L4 12 L-4 12 Z" fill={skin} />
      <Ellipse cx={0} cy={13.5} rx={5} ry={2.2} fill="#000" opacity={0.12} />
      <Circle cx={0} cy={0} r={12} fill={skin} />
      {cut === 'bun' ? <Circle cx={0} cy={-15} r={5.5} fill={hair} /> : null}
      {cut === 'curly' ? (
        <G fill={hair}>
          <Circle cx={-9} cy={-7} r={5.5} /><Circle cx={-3.5} cy={-11.5} r={5.5} /><Circle cx={3.5} cy={-11.5} r={5.5} /><Circle cx={9} cy={-7} r={5.5} />
        </G>
      ) : (
        <Path d="M-12.6 -1 C-13.4 -10.5 -7 -14.5 0 -14.5 C7 -14.5 13.4 -10.5 12.6 -1 C9.5 -6.5 4.5 -8.5 0 -8.5 C-4.5 -8.5 -9.5 -6.5 -12.6 -1 Z" fill={hair} />
      )}
      <Circle cx={-4.3} cy={0.8} r={1.35} fill="#2A2430" />
      <Circle cx={4.3} cy={0.8} r={1.35} fill="#2A2430" />
      <Circle cx={-7.4} cy={4.8} r={2.1} fill="#F08A8A" opacity={0.45} />
      <Circle cx={7.4} cy={4.8} r={2.1} fill="#F08A8A" opacity={0.45} />
      {talk
        ? <Ellipse cx={0} cy={6.4} rx={2.6} ry={2} fill="#8A3B3B" />
        : <Path d="M-3.6 5.4 Q0 8.6 3.6 5.4" stroke="#8A3B3B" strokeWidth={1.3} fill="none" strokeLinecap="round" />}
      {headset ? (
        <G>
          <Path d="M-13 -1 C-14 -19 14 -19 13 -1" stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" />
          <Rect x={-15.8} y={-3.5} width={5} height={9.5} rx={2.5} fill={INK} />
          <Path d="M-13.5 5 C-13.5 11.5 -8.5 12.5 -4.5 10.5" stroke={INK} strokeWidth={1.6} fill="none" strokeLinecap="round" />
          <Circle cx={-4} cy={10.3} r={1.9} fill={INK} />
        </G>
      ) : null}
      {phone ? (
        <G>
          <Path d="M17 34 C25 27 23 15 14.5 9" stroke={top} strokeWidth={8} fill="none" strokeLinecap="round" />
          <Rect x={10.2} y={-7} width={5.4} height={14} rx={2.2} fill={INK} />
          <Circle cx={14} cy={7.5} r={3.6} fill={skin} />
        </G>
      ) : null}
    </G>
  );
}

/** The phone with Lango on, as it looks in a picture: a small dark phone with a coral screen and sound bars. */
function LangoPhone({ x, y, w = 24, grad }: { x: number; y: number; w?: number; grad: string }) {
  const h = w * 1.8;
  const bars = [0.3, 0.6, 0.9, 0.5, 0.35];
  return (
    <G>
      <Rect x={x} y={y} width={w} height={h} rx={w * 0.22} fill={INK} />
      <Rect x={x + w * 0.1} y={y + w * 0.12} width={w * 0.8} height={h - w * 0.24} rx={w * 0.14} fill={`url(#${grad})`} />
      {bars.map((b, k) => {
        const bw = w * 0.09;
        const bh = h * 0.42 * b;
        return <Rect key={k} x={x + w * 0.24 + k * bw * 1.6} y={y + h / 2 - bh / 2} width={bw} height={bh} rx={bw / 2} fill="#FFFFFF" />;
      })}
    </G>
  );
}

/** Three dots that take turns, the way someone talking looks in a chat. */
function Talking({ v, color = colors.white, delay = 0 }: { v: Animated.Value; color?: string; delay?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {[0, 1, 2].map((k) => {
        const a = (k * 0.18 + delay) % 1;
        const up = Math.min(a + 0.18, 0.999);
        const keys = a > 0 ? [0, a, up, 1] : [0, up, Math.min(up + 0.18, 0.999), 1];
        const out = a > 0 ? [0.35, 0.35, 1, 0.35] : [0.35, 1, 0.35, 0.35];
        return <Animated.View key={k} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color, opacity: v.interpolate({ inputRange: keys, outputRange: out }) }} />;
      })}
    </View>
  );
}

const BARS = [0.4, 0.8, 1, 0.55, 0.9, 0.45, 0.75];
/** The sign that Lango is listening, the same in every scene. */
function Listening({ v, still, note }: { v: Animated.Value; still: boolean; note?: string }) {
  const { t } = useT();
  return (
    <View style={styles.listen}>
      <View style={styles.listenDot} />
      <T w="semibold" size={12} color={colors.white} style={{ flexShrink: 1 }}>{t(note || 'Lango is listening')}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 14 }}>
        {BARS.map((h, k) => (
          <Animated.View key={k} style={{ width: 3, height: 14, borderRadius: 2, backgroundColor: colors.white, transform: [{ scaleY: still ? h * 0.6 : v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [h, 0.25 + ((k * 5) % 7) / 10, h] }) }] }} />
        ))}
      </View>
    </View>
  );
}


/** Puts something on a picture at a point given in the picture's own 320 by 200 grid, centred on it. */
function At({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: `${(x / 320) * 100}%`, top: `${(y / 200) * 100}%`, width: 0, height: 0, alignItems: 'center', justifyContent: 'center', overflow: 'visible' }}>
      {children}
    </View>
  );
}

/** Rings that spread from the phone with Lango on: it is hearing something. Still with reduced motion. */
function Pulse({ v, still, x, y }: { v: Animated.Value; still: boolean; x: number; y: number }) {
  const ring = (from: number) => ({
    opacity: still ? 0.3 : v.interpolate({ inputRange: [0, from, Math.min(from + 0.5, 1), 1], outputRange: [0, 0.75, 0, 0] }),
    transform: [{ scale: still ? 1.2 : v.interpolate({ inputRange: [0, from, Math.min(from + 0.5, 1), 1], outputRange: [0.7, 0.7, 1.7, 1.7] }) }],
  });
  return (
    <At x={x} y={y}>
      <Animated.View style={[styles.pulse, ring(0.01)]} />
      <Animated.View style={[styles.pulse, ring(0.45)]} />
    </At>
  );
}

/** A speech bubble with moving dots over whoever is talking. */
function Bubble({ v, x, y, color, delay, tail = 'left' }: { v: Animated.Value; x: number; y: number; color: string; delay?: number; tail?: 'left' | 'right' }) {
  return (
    <At x={x} y={y}>
      <View style={[styles.bubble, { backgroundColor: color }, tail === 'left' ? { borderBottomLeftRadius: 3 } : { borderBottomRightRadius: 3 }]}>
        <Talking v={v} delay={delay} />
      </View>
    </At>
  );
}

function Tag({ x, y, label, you }: { x: number; y: number; label: string; you?: boolean }) {
  return (
    <At x={x} y={y}>
      <View style={[styles.tag, you && { backgroundColor: colors.brand }]}><T w="bold" size={10} color={colors.white} numberOfLines={1}>{label}</T></View>
    </At>
  );
}

/** A video meeting on a laptop: you and three colleagues. Your phone with Lango on stands on the desk. */
function Meeting({ v, still }: { v: Animated.Value; still: boolean }) {
  const { t } = useT();
  return (
    <View style={styles.scene}>
      <View style={styles.picture}>
        <Svg width="100%" height="100%" viewBox="0 0 320 200">
          <Defs>
            <Grad id="m-wall" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFF3E9" /><Stop offset="1" stopColor="#FFDDCC" /></Grad>
            <Grad id="m-sky" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#8FD3FF" /><Stop offset="1" stopColor="#E3F5FF" /></Grad>
            <Grad id="m-desk" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#CC9064" /><Stop offset="1" stopColor="#A86F47" /></Grad>
            <Grad id="m-scr" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#222850" /><Stop offset="1" stopColor="#10142B" /></Grad>
            <Grad id="m-lango" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#F4477A" /><Stop offset="1" stopColor="#D61F52" /></Grad>
          </Defs>
          <Rect x={0} y={0} width={320} height={200} fill="url(#m-wall)" />
          {/* The window, with morning light */}
          <Rect x={8} y={14} width={42} height={70} rx={6} fill="#FFFFFF" />
          <Rect x={12} y={18} width={34} height={62} rx={3} fill="url(#m-sky)" />
          <Circle cx={36} cy={31} r={6} fill="#FFE27A" />
          <Rect x={28} y={18} width={2.4} height={62} fill="#FFFFFF" />
          <Rect x={12} y={47} width={34} height={2.4} fill="#FFFFFF" />
          <Path d="M50 18 L120 158 L50 158 Z" fill="#FFFFFF" opacity={0.22} />
          {/* A picture on the wall and a plant */}
          <Rect x={270} y={18} width={40} height={30} rx={4} fill="#FFFFFF" />
          <Rect x={274} y={22} width={32} height={22} rx={2} fill="#FFD3DE" />
          <Circle cx={298} cy={29} r={3.6} fill="#F4477A" opacity={0.75} />
          <Path d="M274 44 L285 32 L292 39 L297 35 L306 44 Z" fill="#7A4DAE" opacity={0.65} />
          <Path d="M294 142 C281 122 283 104 292 94 C297 108 299 126 294 142 Z" fill="#3FA65A" />
          <Path d="M294 142 C302 122 310 114 318 112 C316 127 307 138 294 142 Z" fill="#4BB866" />
          <Path d="M294 142 C286 129 276 125 268 125 C273 136 284 142 294 142 Z" fill="#2F8F4B" />
          <Path d="M283 138 H305 L302 160 H286 Z" fill="#E8795B" />
          {/* The desk */}
          <Rect x={0} y={158} width={320} height={42} fill="url(#m-desk)" />
          <Rect x={0} y={158} width={320} height={4} fill="#DDA57B" />
          <Ellipse cx={160} cy={168} rx={118} ry={5} fill="#000000" opacity={0.16} />
          {/* The laptop with the meeting on it */}
          <Rect x={66} y={22} width={188} height={134} rx={10} fill="#2A2F4E" />
          <Rect x={72} y={28} width={176} height={122} rx={6} fill="url(#m-scr)" />
          <Rect x={76} y={32} width={82} height={55} rx={6} fill="#FFE0E8" />
          <Rect x={162} y={32} width={82} height={55} rx={6} fill="#D9E6FF" />
          <Rect x={76} y={91} width={82} height={55} rx={6} fill="#DDF5E3" />
          <Rect x={162} y={91} width={82} height={55} rx={6} fill="#EFE1FF" />
          <Person x={117} y={52} s={0.8} top={colors.brand} talk={!still} />
          <Person x={203} y={52} s={0.8} top="#6A7DEB" hair="#8A4B2A" cut="bun" skin="#F7D3B5" />
          <Person x={117} y={111} s={0.8} top="#22B55E" hair="#1E1E24" cut="curly" skin="#B9794F" />
          <Person x={203} y={111} s={0.8} top="#F5A623" hair="#B8BCC8" skin="#E9BE9A" />
          <Rect x={76} y={32} width={82} height={55} rx={6} fill="none" stroke={colors.brand} strokeWidth={2.6} />
          <Path d="M46 156 H274 L282 166 H38 Z" fill="#D9DDEA" />
          <Rect x={140} y={159} width={40} height={3} rx={1.5} fill="#B9BECF" />
          {/* Your phone, standing on the desk, with Lango on */}
          <Ellipse cx={30} cy={166} rx={18} ry={3.5} fill="#000000" opacity={0.18} />
          <LangoPhone x={16} y={116} w={27} grad="m-lango" />
        </Svg>
        <Pulse v={v} still={still} x={29.5} y={140} />
        <Tag x={96} y={80} label={t('You')} you />
        <Bubble v={v} x={140} y={40} color={colors.brand} tail="left" />
        <At x={170} y={181}>
          <View style={styles.know}>
            <Ionicons name="people" size={12} color={colors.white} />
            <T w="semibold" size={11} color={colors.white} numberOfLines={1}>{t('Everyone knows Lango is on')}</T>
          </View>
        </At>
      </View>
      <Listening v={v} still={still} />
    </View>
  );
}

/** Two friends on a bench in the park, talking. The phone with Lango on lies between them. */
function Friend({ v, still }: { v: Animated.Value; still: boolean }) {
  const { t } = useT();
  return (
    <View style={styles.scene}>
      <View style={styles.picture}>
        <Svg width="100%" height="100%" viewBox="0 0 320 200">
          <Defs>
            <Grad id="f-sky" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#86CFFF" /><Stop offset="1" stopColor="#E8F8FF" /></Grad>
            <RadialGradient id="f-sun" cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor="#FFF3B0" stopOpacity={0.95} /><Stop offset="1" stopColor="#FFF3B0" stopOpacity={0} /></RadialGradient>
            <Grad id="f-grass" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#9CDD80" /><Stop offset="1" stopColor="#62B85B" /></Grad>
            <Grad id="f-lango" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#F4477A" /><Stop offset="1" stopColor="#D61F52" /></Grad>
          </Defs>
          <Rect x={0} y={0} width={320} height={200} fill="url(#f-sky)" />
          <Circle cx={262} cy={38} r={38} fill="url(#f-sun)" />
          <Circle cx={262} cy={38} r={14} fill="#FFE27A" />
          <G fill="#FFFFFF" opacity={0.95}>
            <Circle cx={84} cy={30} r={10} /><Circle cx={98} cy={25} r={13} /><Circle cx={114} cy={31} r={9} /><Rect x={80} y={30} width={40} height={10} rx={5} />
            <Circle cx={176} cy={20} r={6} /><Circle cx={185} cy={17} r={8} /><Circle cx={195} cy={21} r={6} /><Rect x={173} y={20} width={26} height={7} rx={3.5} />
          </G>
          <Path d="M214 52 q4 -5 8 0 q4 -5 8 0" stroke="#5B6075" strokeWidth={1.5} fill="none" strokeLinecap="round" />
          <Path d="M146 44 q3 -4 6 0 q3 -4 6 0" stroke="#5B6075" strokeWidth={1.3} fill="none" strokeLinecap="round" />
          {/* Far hills, then the lawn and a path */}
          <Path d="M0 122 C50 94 110 98 160 114 C210 98 270 92 320 112 V200 H0 Z" fill="#BFEAAB" />
          <Path d="M0 140 C80 128 240 128 320 140 V200 H0 Z" fill="url(#f-grass)" />
          <Path d="M96 200 C126 174 194 174 224 200 Z" fill="#F4E4BC" />
          {/* Trees */}
          <Rect x={34} y={88} width={8} height={56} rx={3} fill="#8A5A3A" />
          <Circle cx={38} cy={66} r={30} fill="#3FA65A" />
          <Circle cx={18} cy={86} r={18} fill="#369651" />
          <Circle cx={60} cy={84} r={20} fill="#4BB866" />
          <Circle cx={30} cy={56} r={11} fill="#7AD38A" opacity={0.55} />
          <Rect x={284} y={98} width={7} height={46} rx={3} fill="#8A5A3A" />
          <Circle cx={288} cy={80} r={24} fill="#3FA65A" />
          <Circle cx={304} cy={95} r={15} fill="#369651" />
          <Circle cx={273} cy={94} r={14} fill="#4BB866" />
          <Circle cx={282} cy={72} r={8} fill="#7AD38A" opacity={0.55} />
          {/* Flowers */}
          <Circle cx={60} cy={172} r={2.6} fill="#FFFFFF" /><Circle cx={76} cy={184} r={2.6} fill="#FF8FB1" /><Circle cx={48} cy={188} r={2.2} fill="#FFE27A" />
          <Circle cx={252} cy={176} r={2.6} fill="#FF8FB1" /><Circle cx={270} cy={188} r={2.6} fill="#FFFFFF" /><Circle cx={238} cy={190} r={2.2} fill="#FFE27A" />
          {/* The bench and the two friends */}
          <Ellipse cx={160} cy={174} rx={84} ry={5} fill="#000000" opacity={0.14} />
          <Rect x={96} y={108} width={5} height={38} rx={2} fill="#7B5234" />
          <Rect x={219} y={108} width={5} height={38} rx={2} fill="#7B5234" />
          <Rect x={90} y={110} width={140} height={8} rx={3} fill="#B98458" />
          <Rect x={90} y={122} width={140} height={8} rx={3} fill="#AD7850" />
          <Person x={132} y={98} s={1.12} top={colors.brand} talk={!still} />
          <Person x={190} y={98} s={1.12} top="#F5A623" skin="#D9A27A" hair="#2B2320" cut="long" />
          <Rect x={84} y={141} width={152} height={8} rx={3} fill="#9A6A45" />
          <Rect x={93} y={149} width={6} height={24} fill="#7B5234" />
          <Rect x={221} y={149} width={6} height={24} fill="#7B5234" />
          <Rect x={121} y={147} width={10} height={25} rx={4} fill="#2B3152" /><Rect x={134} y={147} width={10} height={25} rx={4} fill="#2B3152" />
          <Rect x={119} y={169} width={14} height={6} rx={3} fill="#FFFFFF" /><Rect x={132} y={169} width={14} height={6} rx={3} fill="#FFFFFF" />
          <Rect x={179} y={147} width={10} height={25} rx={4} fill="#4E6FB5" /><Rect x={192} y={147} width={10} height={25} rx={4} fill="#4E6FB5" />
          <Rect x={177} y={169} width={14} height={6} rx={3} fill="#3A2A22" /><Rect x={190} y={169} width={14} height={6} rx={3} fill="#3A2A22" />
          {/* The phone with Lango on, lying on the bench between them */}
          <Rect x={153} y={131} width={16} height={11} rx={3} fill={INK} />
          <Rect x={155} y={133} width={12} height={7} rx={2} fill="url(#f-lango)" />
        </Svg>
        <Pulse v={v} still={still} x={161} y={136} />
        <Bubble v={v} x={108} y={72} color={colors.brand} tail="right" />
        <Bubble v={v} x={216} y={72} color="#3D4A7A" delay={0.5} tail="left" />
        <Tag x={132} y={188} label={t('You')} you />
        <Tag x={191} y={188} label={t('Friend')} />
      </View>
      <Listening v={v} still={still} />
    </View>
  );
}

/** A sales call: you at your desk with a headset, the customer at home on the phone. Lango hears your side. */
function Call({ v, still }: { v: Animated.Value; still: boolean }) {
  const { t } = useT();
  const ring = (from: number) => ({
    opacity: still ? 0.35 : v.interpolate({ inputRange: [0, from, Math.min(from + 0.5, 1), 1], outputRange: [0, 0.8, 0, 0] }),
    transform: [{ scale: still ? 1.3 : v.interpolate({ inputRange: [0, from, Math.min(from + 0.5, 1), 1], outputRange: [0.8, 0.8, 1.8, 1.8] }) }],
  });
  return (
    <View style={styles.scene}>
      <View style={[styles.picture, { backgroundColor: 'transparent' }]}>
        <Svg width="100%" height="100%" viewBox="0 0 320 200">
          <Defs>
            <Grad id="c-office" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#E3ECFF" /><Stop offset="1" stopColor="#C4D5FF" /></Grad>
            <Grad id="c-home" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFEEDD" /><Stop offset="1" stopColor="#FFD7B8" /></Grad>
            <Grad id="c-desk" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#CC9064" /><Stop offset="1" stopColor="#A86F47" /></Grad>
            <RadialGradient id="c-lamp" cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor="#FFF3B0" stopOpacity={0.9} /><Stop offset="1" stopColor="#FFF3B0" stopOpacity={0} /></RadialGradient>
            <Grad id="c-lango" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#F4477A" /><Stop offset="1" stopColor="#D61F52" /></Grad>
          </Defs>
          {/* Left: your office */}
          <Rect x={0} y={0} width={153} height={200} rx={16} fill="url(#c-office)" />
          <Rect x={12} y={12} width={52} height={34} rx={4} fill="#FFFFFF" />
          <Rect x={19} y={32} width={6} height={9} rx={1.5} fill="#FFB3C6" /><Rect x={29} y={27} width={6} height={14} rx={1.5} fill="#FF8FB1" />
          <Rect x={39} y={22} width={6} height={19} rx={1.5} fill="#F4477A" /><Rect x={49} y={18} width={6} height={23} rx={1.5} fill="#D61F52" />
          <Rect x={112} y={16} width={28} height={4} rx={2} fill="#FFFFFF" opacity={0.9} /><Rect x={112} y={25} width={20} height={4} rx={2} fill="#FFFFFF" opacity={0.7} />
          <Person x={80} y={86} s={1.5} top={colors.brand} talk={!still} headset />
          <Path d="M0 152 H153 V184 a16 16 0 0 1 -16 16 H16 a16 16 0 0 1 -16 -16 Z" fill="url(#c-desk)" />
          <Rect x={0} y={152} width={153} height={4} fill="#DDA57B" />
          <Rect x={104} y={126} width={40} height={28} rx={3} fill="#2A2F4E" />
          <Circle cx={124} cy={140} r={3} fill="#FFFFFF" opacity={0.5} />
          <Rect x={98} y={154} width={52} height={4} rx={2} fill="#D9DDEA" />
          <Ellipse cx={24} cy={176} rx={15} ry={3} fill="#000000" opacity={0.18} />
          <LangoPhone x={12} y={132} w={24} grad="c-lango" />
          {/* Right: the customer at home */}
          <Rect x={167} y={0} width={153} height={200} rx={16} fill="url(#c-home)" />
          <Rect x={182} y={16} width={36} height={28} rx={3} fill="#FFFFFF" />
          <Rect x={186} y={20} width={28} height={20} rx={2} fill="#CFE8D6" />
          <Circle cx={207} cy={26} r={3} fill="#FFE27A" /><Path d="M186 40 L196 29 L203 36 L207 33 L214 40 Z" fill="#3FA65A" opacity={0.8} />
          <Circle cx={292} cy={62} r={30} fill="url(#c-lamp)" />
          <Rect x={290.5} y={70} width={3} height={84} fill="#8A5A3A" />
          <Path d="M278 72 L306 72 L299 48 L285 48 Z" fill="#FFC857" />
          <Rect x={178} y={112} width={132} height={70} rx={18} fill="#7C8CE6" />
          <Person x={238} y={88} s={1.5} top="#F5A623" skin="#EBC4A0" hair="#C9CCD6" cut="bun" phone />
          <Path d="M167 160 H320 V184 a16 16 0 0 1 -16 16 H183 a16 16 0 0 1 -16 -16 Z" fill="#6A7DEB" />
          <Rect x={170} y={140} width={22} height={52} rx={10} fill="#5A6CD9" /><Rect x={296} y={140} width={22} height={52} rx={10} fill="#5A6CD9" />
          {/* The line between them */}
          <Path d="M108 58 C134 30 186 30 212 58" stroke="#FFFFFF" strokeWidth={2.2} strokeDasharray="3 6" strokeLinecap="round" fill="none" />
        </Svg>
        <At x={160} y={36}>
          <Animated.View style={[styles.ring, ring(0.01)]} />
          <Animated.View style={[styles.ring, ring(0.45)]} />
          <View style={styles.phone}><Ionicons name="call" size={15} color={colors.white} /></View>
        </At>
        <Pulse v={v} still={still} x={24} y={153} />
        <Bubble v={v} x={38} y={66} color={colors.brand} tail="right" />
        <Tag x={70} y={178} label={t('You')} you />
        <Tag x={244} y={180} label={t('Customer')} />
      </View>
      <Listening v={v} still={still} note="Lango hears your side" />
    </View>
  );
}

/** One scene, with its title. `run` is false with reduced motion: the picture is still and simply appears. */
export function IntroScene({ scene, run }: { scene: SceneKey; run: boolean }) {
  const { t } = useT();
  const v = useLoop(run, 1500);
  const [show] = useState(() => new Animated.Value(run ? 0 : 1));
  useEffect(() => {
    if (!run) { show.setValue(1); return; }
    const a = Animated.timing(show, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    a.start();
    return () => a.stop();
  }, [run, show]);
  const Scene = scene === 'meeting' ? Meeting : scene === 'friend' ? Friend : Call;
  return (
    <Animated.View style={{ alignSelf: 'stretch', opacity: show, transform: [{ scale: show.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
      <T w="bold" size={16} color={colors.white} style={{ textAlign: 'center', marginBottom: 10 }}>{t(SCENES.find((s) => s.key === scene)!.title)}</T>
      <Scene v={v} still={!run} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scene: { alignSelf: 'stretch', gap: 10, alignItems: 'center' },
  // Every picture is drawn on a 320 by 200 grid, so this box keeps that shape at any width.
  picture: { alignSelf: 'stretch', aspectRatio: 1.6, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#FFE9DC' },
  know: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(23,27,52,0.86)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  listen: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1, backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7, maxWidth: '100%' },
  listenDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.white },
  tag: { backgroundColor: 'rgba(23,27,52,0.82)', borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  bubble: { borderRadius: 11, paddingHorizontal: 8, paddingVertical: 6 },
  pulse: { position: 'absolute', width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: colors.white },
  ring: { position: 'absolute', width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: '#34C36B' },
  phone: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#22B55E', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.white },
});
