// Short lines shown one at a time, sliding sideways. It moves only while its screen is in front, stands
// still when motion is reduced, and a tap shows the next line. Used by Home and by Feedback.
import { useCallback, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { T, tap } from './ui';
import { isRTL } from '@/lib/i18n';
import { colors } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';

const NATIVE = Platform.OS !== 'web';
const EVERY_MS = 4200;

export function SlidingLines({ lines, size = 24 }: { lines: string[]; size?: number }) {
  const reduced = useReducedMotion();
  const count = lines.length;
  const [at, setAt] = useState(0);
  const [slide] = useState(() => new Animated.Value(0));
  const busy = useRef(false);
  const width = useRef(260);
  // A longer note stays longer, so it can be read to the end.
  const every = Math.max(EVERY_MS, lines.reduce((a, b) => Math.max(a, b.length), 0) * 65);
  const next = useCallback(() => {
    if (busy.current || count < 2) return;
    // In a browser the new line slides in by CSS (below): no script runs on every frame while the page sits still.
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
      const id = setInterval(next, every);
      return () => { clearInterval(id); slide.stopAnimation(); slide.setValue(0); busy.current = false; };
    }, [next, every, reduced, slide]),
  );
  const line = lines[at % count];
  // The longest line, unseen, keeps the height, so the page below never jumps.
  const longest = lines.reduce((a, b) => (b.length > a.length ? b : a), '');
  const text = { lineHeight: Math.round(size * 1.38) };

  return (
    <Pressable onPress={() => { tap(); next(); }} accessibilityRole="button" accessibilityLabel={line}>
      <View style={styles.window} onLayout={(e) => { width.current = e.nativeEvent.layout.width + 24; }}>
        <T w="extrabold" size={size} style={[text, { opacity: 0 }]} aria-hidden>{longest}</T>
        <Animated.View
          key={NATIVE ? 'line' : at}
          style={[StyleSheet.absoluteFill, NATIVE ? { transform: [{ translateX: slide }] } : reduced ? null : isRTL() ? web.fromLeft : web.fromRight]}
        >
          <T w="extrabold" size={size} color={colors.white} style={text}>{line}</T>
        </Animated.View>
      </View>
      {count > 1 ? (
        <View style={styles.dots}>
          {lines.map((x, i) => <View key={i} style={[styles.dot, i === at % count && styles.dotOn]} />)}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  window: { overflow: 'hidden' },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.4)' },
  dotOn: { width: 18, backgroundColor: colors.white },
});

// Browsers only (react-native-web reads keyframes from a style sheet).
const enter = (from: string) => ({ animationKeyframes: [{ '0%': { opacity: 0, transform: `translateX(${from})` }, '100%': { opacity: 1, transform: 'translateX(0px)' } }], animationDuration: '420ms', animationTimingFunction: 'ease-out' });
const web = StyleSheet.create({ fromRight: enter('40px'), fromLeft: enter('-40px') } as Record<'fromRight' | 'fromLeft', object>);
