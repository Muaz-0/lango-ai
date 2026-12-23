// The Christmas night around Santa, in Lango's colours: a string of lights that twinkle and a snowy ground
// with two small trees. Pure decoration: it takes no touches and says nothing to screen readers.
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';

const NATIVE = Platform.OS !== 'web';
const BULBS = ['#FFD447', '#4ADE80', '#60A5FA', '#FFFFFF', '#FF9A3D'];

/** Two strings of bulbs that take turns to glow. Still when motion is reduced. */
export function ChristmasLights({ width, reduced }: { width: number; reduced: boolean }) {
  const [glow] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced) return;
    const step = (to: number) => Animated.timing(glow, { toValue: to, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE });
    const loop = Animated.loop(Animated.sequence([step(0.35), step(1)]));
    loop.start();
    return () => loop.stop();
  }, [glow, reduced]);
  const n = Math.max(7, Math.round(width / 42));
  const gap = width / n;
  // The wire hangs in shallow loops; a bulb sits under the lowest part of each.
  const wire = Array.from({ length: n }, (_, i) => `M${i * gap} 4 Q ${i * gap + gap / 2} 18 ${(i + 1) * gap} 4`).join(' ');
  const set = (odd: number) => (
    <Svg width={width} height={34}>
      {Array.from({ length: n }, (_, i) => i).filter((i) => i % 2 === odd).map((i) => (
        <Circle key={`h${i}`} cx={i * gap + gap / 2} cy={19} r={9} fill={BULBS[i % BULBS.length]} opacity={0.28} />
      ))}
      {Array.from({ length: n }, (_, i) => i).filter((i) => i % 2 === odd).map((i) => (
        <Circle key={i} cx={i * gap + gap / 2} cy={19} r={5} fill={BULBS[i % BULBS.length]} />
      ))}
    </Svg>
  );
  return (
    <View style={[styles.lights, { width }]} pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={34}><Path d={wire} stroke="rgba(255,255,255,0.55)" strokeWidth={1.5} fill="none" /></Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: glow }]}>{set(0)}</Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: glow.interpolate({ inputRange: [0.35, 1], outputRange: [1, 0.35] }) }]}>{set(1)}</Animated.View>
    </View>
  );
}

/** Snowy hills with a small tree at each side, for Santa to stand in. */
export function SnowGround({ width, height }: { width: number; height: number }) {
  const h = height;
  const w = width;
  const tree = (x: number, base: number, size: number) => (
    <>
      <Polygon points={`${x},${base - size} ${x - size * 0.34},${base - size * 0.45} ${x + size * 0.34},${base - size * 0.45}`} fill="#1F8A5B" />
      <Polygon points={`${x},${base - size * 0.72} ${x - size * 0.45},${base} ${x + size * 0.45},${base}`} fill="#177048" />
      <Circle cx={x} cy={base - size} r={3.5} fill="#FFD447" />
    </>
  );
  return (
    <View style={[styles.ground, { width: w, height: h }]} pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={w} height={h}>
        {/* Both drifts end in a soft curve, so no straight edge shows above the caption. */}
        <Path d={`M0 ${h * 0.55} Q ${w * 0.22} ${h * 0.18} ${w * 0.5} ${h * 0.5} T ${w} ${h * 0.42} V ${h * 0.8} Q ${w * 0.5} ${h * 1.12} 0 ${h * 0.8} Z`} fill="rgba(255,255,255,0.45)" />
        {tree(w * 0.09, h * 0.66, h * 0.55)}
        {tree(w * 0.91, h * 0.6, h * 0.48)}
        <Path d={`M0 ${h * 0.74} Q ${w * 0.3} ${h * 0.46} ${w * 0.62} ${h * 0.7} T ${w} ${h * 0.66} Q ${w * 0.75} ${h * 1.02} ${w * 0.5} ${h * 0.99} Q ${w * 0.22} ${h * 1.02} 0 ${h * 0.74} Z`} fill="#FFFFFF" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  lights: { height: 34, alignSelf: 'center' },
  ground: { position: 'absolute', bottom: -6, alignSelf: 'center' },
});
