// Falling snow, drawn with plain views. Two layers fall at different speeds and sway a little, so it has
// depth. Each layer is drawn twice, one above the other, and moves down by exactly one screen: the loop has
// no jump. Everything runs on Animated values (no React state). With reduced motion the flakes stand still.
import { memo, useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';

const NATIVE = Platform.OS !== 'web';
const flakes = (n: number, a: number, b: number, r0: number, dr: number) =>
  Array.from({ length: n }, (_, i) => ({ x: ((i * a + 7) % 100) / 100, y: ((i * b + 3) % 100) / 100, r: r0 + (i % 3) * dr }));
// Fixed, so the snow looks the same every time.
const LAYERS = [
  { ms: 15000, sway: 6, color: 'rgba(255,255,255,0.55)', dots: flakes(14, 47, 29, 1.5, 0.6) },
  { ms: 9000, sway: 12, color: 'rgba(255,255,255,0.9)', dots: flakes(9, 61, 37, 2.6, 0.9) },
];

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

function Layer({ w, h, still, layer }: { w: number; h: number; still: boolean; layer: (typeof LAYERS)[number] }) {
  const fall = useLoop(!still, layer.ms);
  const sway = useLoop(!still, layer.ms * 0.6);
  const tile = (key: number, top: number) => (
    <View key={key} style={{ position: 'absolute', left: 0, top, width: w, height: h }}>
      {layer.dots.map((f, i) => <View key={i} style={{ position: 'absolute', left: f.x * w, top: f.y * h, width: f.r * 2, height: f.r * 2, borderRadius: f.r, backgroundColor: layer.color }} />)}
    </View>
  );
  if (still) return <View style={StyleSheet.absoluteFill}>{tile(0, 0)}</View>;
  return (
    <Animated.View
      style={{
        position: 'absolute', left: 0, top: -h, width: w, height: h * 2,
        transform: [
          { translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [0, h] }) },
          { translateX: sway.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, layer.sway, 0, -layer.sway, 0] }) },
        ],
      }}
    >
      {tile(0, 0)}
      {tile(1, h)}
    </Animated.View>
  );
}

export const SnowFall = memo(function SnowFall({ w, h, reduced }: { w: number; h: number; reduced: boolean }) {
  if (w <= 0 || h <= 0) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {LAYERS.map((layer, i) => <Layer key={i} w={w} h={h} still={reduced} layer={layer} />)}
    </View>
  );
});
