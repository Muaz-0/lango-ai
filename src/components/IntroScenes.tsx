// The three everyday moments shown on the first intro page, before the example analysis: a meeting where
// everyone knows Lango is on, a talk with a friend in the park, and a sales call with a customer. They say
// one thing: the Live Coach listens to the conversations of your day, not only to a take you start in the app.
// Drawn with views and SVG (no images, no video). Only what the app really does is shown: Lango is turned on
// by the person, a sign says it is listening, and on a phone call it hears the person's own side.
// Everything that moves is an Animated value. They are marked as examples by the page that shows them.
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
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

/** A person from the shoulders up. */
function Bust({ size, color, skin = '#F6CDAE', hair = '#3A2A22' }: { size: number; color: string; skin?: string; hair?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Path d="M3 40 C3 29 11 25 20 25 C29 25 37 29 37 40 Z" fill={color} />
      <Rect x={17} y={20} width={6} height={7} rx={2} fill={skin} />
      <Circle cx={20} cy={14} r={8.5} fill={skin} />
      <Path d="M11.5 13 C11.5 7 15.5 4.5 20 4.5 C24.5 4.5 28.5 7 28.5 13 C26 10.5 23 9.5 20 9.5 C17 9.5 14 10.5 11.5 13 Z" fill={hair} />
    </Svg>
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

/** A video meeting: you, your manager and a teammate. Everyone knows Lango is on. */
function Meeting({ v, still }: { v: Animated.Value; still: boolean }) {
  const { t } = useT();
  return (
    <View style={styles.scene}>
      <View style={styles.know}>
        <Ionicons name="people" size={12} color={colors.white} />
        <T w="semibold" size={11} color={colors.white}>{t('Everyone knows Lango is on')}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch', flex: 1 }}>
        <View style={[styles.tile, { flex: 1.25, borderColor: colors.brand }]}>
          <Bust size={104} color={colors.brand} />
          <View style={styles.name}><T w="semibold" size={10} color={colors.white}>{t('You')}</T><Talking v={v} /></View>
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          <View style={styles.tile}>
            <Bust size={58} color="#6A7DEB" hair="#6B4A2B" />
            <View style={styles.name}><T w="semibold" size={10} color={colors.white}>{t('Manager')}</T></View>
          </View>
          <View style={styles.tile}>
            <Bust size={58} color="#22B55E" skin="#D9A87E" hair="#1E1E24" />
            <View style={styles.name}><T w="semibold" size={10} color={colors.white}>{t('Team')}</T></View>
          </View>
        </View>
      </View>
      <Listening v={v} still={still} />
    </View>
  );
}

/** Two friends on a bench in the park, talking. The phone with Lango on is next to you. */
function Friend({ v, still }: { v: Animated.Value; still: boolean }) {
  const { t } = useT();
  return (
    <View style={styles.scene}>
      <View style={styles.park}>
        <LinearGradient colors={['#8ED6FF', '#D8F3C4']} style={StyleSheet.absoluteFill} />
        <Svg width="100%" height="100%" viewBox="0 0 300 150" preserveAspectRatio="xMidYMax slice" style={StyleSheet.absoluteFill}>
          <Circle cx={252} cy={30} r={16} fill="#FFE27A" />
          <Ellipse cx={70} cy={150} rx={150} ry={38} fill="#8FD67B" />
          <Ellipse cx={240} cy={156} rx={140} ry={40} fill="#7CCB69" />
          <Rect x={36} y={64} width={9} height={52} rx={3} fill="#8A5A3A" />
          <Circle cx={40} cy={50} r={28} fill="#3FA65A" />
          <Circle cx={60} cy={62} r={18} fill="#4BB866" />
          <Rect x={88} y={112} width={128} height={7} rx={3} fill="#9A6A45" />
          <Rect x={96} y={119} width={6} height={18} fill="#7B5234" />
          <Rect x={202} y={119} width={6} height={18} fill="#7B5234" />
          <Rect x={88} y={92} width={128} height={6} rx={3} fill="#B07D55" />
        </Svg>
        <View style={styles.bench}>
          <View style={{ alignItems: 'center' }}>
            <View style={[styles.say, { backgroundColor: colors.brand }]}><Talking v={v} /></View>
            <Bust size={70} color={colors.brand} />
            <T w="bold" size={10} color="#23402B">{t('You')}</T>
          </View>
          <View style={{ alignItems: 'center' }}>
            <View style={[styles.say, { backgroundColor: '#3D4A7A' }]}><Talking v={v} delay={0.5} /></View>
            <Bust size={70} color="#F5A623" skin="#E3B38D" hair="#5A3A22" />
            <T w="bold" size={10} color="#23402B">{t('Friend')}</T>
          </View>
        </View>
      </View>
      <Listening v={v} still={still} />
    </View>
  );
}

/** A sales call: you on the phone with a customer. Lango hears your side of the call. */
function Call({ v, still }: { v: Animated.Value; still: boolean }) {
  const { t } = useT();
  const ring = (from: number) => ({
    opacity: still ? 0.35 : v.interpolate({ inputRange: [0, from, Math.min(from + 0.5, 1), 1], outputRange: [0, 0.7, 0, 0] }),
    transform: [{ scale: still ? 1.3 : v.interpolate({ inputRange: [0, from, Math.min(from + 0.5, 1), 1], outputRange: [0.8, 0.8, 1.9, 1.9] }) }],
  });
  return (
    <View style={styles.scene}>
      <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', flex: 1, gap: 6, paddingVertical: 18 }}>
        <View style={[styles.tile, { borderColor: colors.brand }]}>
          <Bust size={104} color={colors.brand} />
          <View style={styles.name}><T w="semibold" size={10} color={colors.white}>{t('You')}</T><Talking v={v} /></View>
        </View>
        <View style={{ width: 54, height: 54, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[styles.ring, ring(0.01)]} />
          <Animated.View style={[styles.ring, ring(0.45)]} />
          <View style={styles.phone}><Ionicons name="call" size={18} color={colors.white} /></View>
        </View>
        <View style={styles.tile}>
          <Bust size={104} color="#3D8BFD" skin="#E9BE9A" hair="#B0B4C0" />
          <View style={styles.name}><T w="semibold" size={10} color={colors.white}>{t('Customer')}</T></View>
        </View>
      </View>
      <Listening v={v} still={still} note="Lango hears your side" />
    </View>
  );
}

/** One scene, with its title. `run` is false with reduced motion: the picture is still. */
export function IntroScene({ scene, run }: { scene: SceneKey; run: boolean }) {
  const { t } = useT();
  const v = useLoop(run, 1500);
  const [show] = useState(() => new Animated.Value(run ? 0 : 1));
  useEffect(() => {
    if (!run) { show.setValue(1); return; }
    const a = Animated.timing(show, { toValue: 1, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    a.start();
    return () => a.stop();
  }, [run, show]);
  const Scene = scene === 'meeting' ? Meeting : scene === 'friend' ? Friend : Call;
  return (
    <Animated.View style={{ alignSelf: 'stretch', flex: 1, opacity: show, transform: [{ translateX: show.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }}>
      <T w="bold" size={15} color={colors.white} style={{ textAlign: 'center', marginBottom: 8 }}>{t(SCENES.find((s) => s.key === scene)!.title)}</T>
      <Scene v={v} still={!run} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scene: { alignSelf: 'stretch', flex: 1, gap: 8, alignItems: 'center' },
  tile: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end', backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: radius.md, borderWidth: 1.5, borderColor: 'transparent', overflow: 'hidden', paddingTop: 6, minHeight: 60 },
  name: { position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 2 },
  know: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  listen: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1, backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, maxWidth: '100%' },
  listenDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.white },
  park: { alignSelf: 'stretch', flex: 1, minHeight: 150, borderRadius: radius.md, overflow: 'hidden', justifyContent: 'flex-end' },
  bench: { flexDirection: 'row', justifyContent: 'center', gap: 26, paddingBottom: 10 },
  say: { borderRadius: 10, paddingHorizontal: 7, paddingVertical: 5, marginBottom: 2 },
  ring: { position: 'absolute', width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: '#34C36B' },
  phone: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#22B55E', alignItems: 'center', justifyContent: 'center' },
});
