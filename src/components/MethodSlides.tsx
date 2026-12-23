// The top of Home says how Lango teaches, one short line at a time, sliding sideways: you learn from your
// own mistakes. When the learner has really fixed some, one line says how many; nothing is claimed before.
// It moves only while Home is in front, stands still when motion is reduced, and a tap shows the next line.
import { useCallback, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { T, tap } from './ui';
import { isRTL } from '@/lib/i18n';
import { colors } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';

const NATIVE = Platform.OS !== 'web';
const EVERY_MS = 4200;
const LINES = [
  'Your own mistakes are your best lessons.',
  'Hear it, fix it, say it right.',
  'Fix it in your own voice and it stays.',
  'Every mistake you fix makes you stronger.',
];

export function MethodSlides({ mastered, right }: { mastered: number; right: number }) {
  const { t } = useT();
  const reduced = useReducedMotion();
  // The learner's own proof comes first, when there is one.
  const proof = mastered > 0 ? t('Mistakes you have mastered: {n}. You are getting better.', { n: mastered }) : right > 0 ? t('Sentences you now say right: {n}. Keep going.', { n: right }) : null;
  const lines = [...(proof ? [proof] : []), ...LINES.map((x) => t(x))];
  const count = lines.length;
  const [at, setAt] = useState(0);
  const [slide] = useState(() => new Animated.Value(0));
  const busy = useRef(false);
  const width = useRef(260);
  const next = useCallback(() => {
    if (busy.current) return;
    // In a browser the new line slides in by CSS (below): no script runs on every frame while Home sits still.
    if (reduced || !NATIVE) { setAt((i) => (i + 1) % count); return; }
    busy.current = true;
    const out = isRTL() ? width.current : -width.current;
    const move = (to: number) => Animated.timing(slide, { toValue: to, duration: 260, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE });
    move(out).start(() => {
      setAt((i) => (i + 1) % count);
      slide.setValue(-out);
      move(0).start(() => { busy.current = false; });
    });
  }, [count, reduced, slide]);
  useFocusEffect(
    useCallback(() => {
      if (reduced) return;
      const id = setInterval(next, EVERY_MS);
      return () => { clearInterval(id); slide.stopAnimation(); slide.setValue(0); busy.current = false; };
    }, [next, reduced, slide]),
  );
  const line = lines[at % count];
  // The longest line, unseen, keeps the height, so the page below never jumps.
  const longest = lines.reduce((a, b) => (b.length > a.length ? b : a), '');

  return (
    <Pressable onPress={() => { tap(); next(); }} accessibilityRole="button" accessibilityLabel={line} style={styles.wrap}>
      <View style={styles.window} onLayout={(e) => { width.current = e.nativeEvent.layout.width + 24; }}>
        <T w="extrabold" size={24} style={[styles.line, { opacity: 0 }]} aria-hidden>{longest}</T>
        <Animated.View
          key={NATIVE ? 'line' : at}
          style={[StyleSheet.absoluteFill, NATIVE ? { transform: [{ translateX: slide }] } : reduced ? null : isRTL() ? web.fromLeft : web.fromRight]}
        >
          <T w="extrabold" size={24} color={colors.white} style={styles.line}>{line}</T>
        </Animated.View>
      </View>
      <View style={styles.dots}>
        {lines.map((x, i) => <View key={x} style={[styles.dot, i === at % count && styles.dotOn]} />)}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 16 },
  window: { overflow: 'hidden' },
  line: { lineHeight: 33 },
  dots: { flexDirection: 'row', gap: 6, marginTop: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.4)' },
  dotOn: { width: 18, backgroundColor: colors.white },
});

// Browsers only (react-native-web reads keyframes from a style sheet).
const enter = (from: string) => ({ animationKeyframes: [{ '0%': { opacity: 0, transform: `translateX(${from})` }, '100%': { opacity: 1, transform: 'translateX(0px)' } }], animationDuration: '420ms', animationTimingFunction: 'ease-out' });
const web = StyleSheet.create({ fromRight: enter('40px'), fromLeft: enter('-40px') } as Record<'fromRight' | 'fromLeft', object>);
