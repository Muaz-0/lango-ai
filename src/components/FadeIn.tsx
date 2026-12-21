// A short entrance: fades in and rises a few points. Runs once, on the native thread on phones.
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleProp, ViewStyle } from 'react-native';
import { motion } from '@/lib/theme';

export function FadeIn({ children, delay = 0, style, rise = 10 }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle>; rise?: number }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: motion.enter, delay, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    a.start();
    return () => a.stop();
  }, [v, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}
