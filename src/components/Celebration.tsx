// The moment something is said right: the screen glows green and gives a short shake, confetti bursts and a badge says so,
// with the points just earned when there really are some. With motion reduced only the badge shows.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from './ui';
import { colors, radius, shadow } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';

const NATIVE = Platform.OS !== 'web';
const PIECES = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * Math.PI * 2;
  const far = 90 + (i % 3) * 38;
  return { x: Math.cos(angle) * far, y: Math.sin(angle) * far + 30, color: [colors.brand, colors.good, colors.accent, colors.filler, colors.gold][i % 5], turn: i % 2 ? '220deg' : '-180deg' };
});
const CHEERS = ['You said it right!', 'Great, that one is fixed!', 'Yes! Keep going.'];

/** `burst` counts the good moments; each new number plays once. `points` is the learner's score now. */
export function useCelebration(points: number) {
  const reduced = useReducedMotion();
  const [burst, setBurst] = useState(0);
  const [shake] = useState(() => new Animated.Value(0));
  const [run] = useState(() => new Animated.Value(0));
  const [gained, setGained] = useState(0);
  const [on, setOn] = useState(false);
  // The score at the last good moment (or when the screen opened): only what was added since is shown.
  const before = useRef(points);
  const now = useRef(points);
  useEffect(() => { now.current = points; }, [points]);
  // Small while the learner is still reading aloud: nothing covers the words.
  const [small, setSmall] = useState(false);
  const [finish, setFinish] = useState(false);
  const celebrate = useCallback((quiet?: boolean, whole?: boolean) => { setSmall(quiet === true); setFinish(whole === true); setBurst((n) => n + 1); }, []);
  useEffect(() => {
    if (!burst) return;
    tap('success');
    // In a browser the phone buzzes where the browser allows it (Android); an iPhone browser cannot, so there the shake is on screen only.
    if (!NATIVE && !reduced) { try { (globalThis.navigator as { vibrate?: (p: number[]) => boolean } | undefined)?.vibrate?.([30, 50, 70]); } catch {} }
    // Read after the render that saved the new attempt, so the points are the real ones.
    const gain = Math.max(0, now.current - before.current);
    before.current = now.current;
    setGained(gain);
    setOn(true);
    run.setValue(0);
    const anim = Animated.timing(run, { toValue: 1, duration: finish ? 2600 : 1500, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE });
    anim.start(({ finished }) => { if (finished) setOn(false); });
    if (!reduced) {
      const to = (x: number) => Animated.timing(shake, { toValue: x, duration: 55, useNativeDriver: NATIVE });
      Animated.sequence([to(9), to(-8), to(7), to(-5), to(3), to(0)]).start();
    }
    return () => anim.stop();
  }, [burst, run, shake, reduced, finish]);
  return { celebrate, shake, overlay: on ? <Overlay run={run} burst={burst} gained={gained} reduced={reduced} small={small} finish={finish} /> : null };
}

function Overlay({ run, burst, gained, reduced, small, finish }: { run: Animated.Value; burst: number; gained: number; reduced: boolean; small: boolean; finish: boolean }) {
  const { t } = useT();
  const opacity = run.interpolate({ inputRange: [0, 0.08, 0.8, 1], outputRange: [0, 1, 1, 0] });
  if (small) {
    return (
      <View style={[styles.overlay, styles.top]} pointerEvents="none">
        {/* A soft green flash behind the words: it tells the reader a fix landed without covering what they read. */}
        {reduced ? null : <Animated.View style={[styles.glow, { opacity: run.interpolate({ inputRange: [0, 0.1, 0.5, 1], outputRange: [0, 0.2, 0, 0] }) }]} />}
        <Animated.View style={[styles.pill, { opacity }]} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle" size={20} color={colors.good} />
          <T w="bold" size={14}>{t(CHEERS[(burst - 1) % CHEERS.length])}</T>
        </Animated.View>
      </View>
    );
  }
  return (
    <View style={styles.overlay} pointerEvents="none">
      {reduced ? null : <Animated.View style={[styles.glow, { opacity: run.interpolate({ inputRange: [0, 0.07, 0.45, 1], outputRange: [0, 0.32, 0, 0] }) }]} />}
      {reduced ? null : PIECES.map((p, i) => (
        <Animated.View
          key={i}
          style={[styles.piece, { backgroundColor: p.color, opacity, transform: [
            { translateX: run.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, p.x, p.x * 1.1] }) },
            { translateY: run.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, p.y, p.y + 90] }) },
            { rotate: run.interpolate({ inputRange: [0, 1], outputRange: ['0deg', p.turn] }) },
          ] }]}
        />
      ))}
      <Animated.View style={[styles.badge, { opacity, transform: [{ scale: reduced ? 1 : run.interpolate({ inputRange: [0, 0.12, 0.22, 1], outputRange: [0.5, 1.12, 1, 1] }) }] }]} accessibilityLiveRegion="assertive">
        <View style={[styles.tick, finish && { backgroundColor: colors.gold }]}><Ionicons name={finish ? 'trophy' : 'checkmark'} size={30} color={colors.white} /></View>
        <T w="extrabold" size={finish ? 22 : 17} style={{ textAlign: 'center' }}>{finish ? t('Congratulations!') : t(CHEERS[(burst - 1) % CHEERS.length])}</T>
        {finish ? <T size={14} color={colors.inkSoft} style={{ textAlign: 'center' }}>{t('You said the whole paragraph right.')}</T> : null}
        {gained > 0 ? <T w="bold" size={15} color={colors.brand}>{t('+{n} points', { n: gained })}</T> : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', zIndex: 20 },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.good },
  top: { justifyContent: 'flex-start', paddingTop: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.white, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 16, ...shadow },
  badge: { alignItems: 'center', gap: 6, backgroundColor: colors.white, borderRadius: radius.lg, paddingVertical: 18, paddingHorizontal: 26, maxWidth: 280, ...shadow },
  tick: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.good, alignItems: 'center', justifyContent: 'center' },
  piece: { position: 'absolute', width: 10, height: 14, borderRadius: 3 },
});
