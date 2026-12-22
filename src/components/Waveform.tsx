// A live waveform made of bars. Every bar follows the same loudness value (an Animated value the
// recorder meter sets a few times a second), each with its own height, so the screen never re-renders
// while the mic is on. A slow shimmer runs only while recording, on the native thread on phones.
import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { colors } from '@/lib/theme';

const SHAPE = [0.35, 0.55, 0.8, 0.5, 0.95, 0.7, 1, 0.6, 0.85, 0.45, 0.9, 0.65, 0.75, 0.4, 0.6, 0.3];

export function Waveform({ level, active, color = colors.brand, height = 56 }: { level: Animated.Value; active: boolean; color?: string; height?: number }) {
  const [shimmer] = useState(() => new Animated.Value(0));
  // Web runs Animated on the JS thread, so there the bars follow the loudness only (a few updates a second).
  const native = Platform.OS !== 'web';
  useEffect(() => {
    if (!active || !native) { shimmer.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(shimmer, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [active, shimmer, native]);
  // Built once: a new set of animated nodes on every render would be rebuilt every second while recording.
  const scales = useMemo(() => SHAPE.map((k, i) => {
    // Loudness sets the height; the shimmer gives neighbouring bars a slightly different rhythm.
    const loud = level.interpolate({ inputRange: [0, 1], outputRange: [0.12, Math.max(0.2, k)] });
    if (!native) return loud;
    const wobble = shimmer.interpolate({ inputRange: [0, 0.5, 1], outputRange: i % 2 ? [0.85, 1.1, 0.85] : [1.1, 0.85, 1.1] });
    return Animated.multiply(loud, wobble);
  }), [level, shimmer, native]);
  return (
    <View style={{ height, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {scales.map((scale, i) => (
        <Animated.View
          key={i}
          style={{ width: 4, height, borderRadius: 2, backgroundColor: color, opacity: active ? 0.9 : 0.25, transform: [{ scaleY: active ? scale : 0.12 }] }}
        />
      ))}
    </View>
  );
}
