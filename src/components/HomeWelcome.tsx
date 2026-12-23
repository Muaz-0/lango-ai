// The hello a new person gets when they reach Home for the first time: their name, over the brand colour,
// for a moment. A tap closes it sooner. It reads nothing and asks for nothing.
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet } from 'react-native';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { Logo, T } from './ui';
import { colors } from '@/lib/theme';
import { useStore } from '@/lib/store';
import { useT } from '@/lib/useT';

const NATIVE = Platform.OS !== 'web';
const STAYS_MS = 2400;

export function HomeWelcome() {
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  return welcome === '1' ? <Hello /> : null;
}

function Hello() {
  // Home's own navigation: if another tab is opened meanwhile, the clearing still lands on Home.
  const navigation = useNavigation<any>();
  const { t } = useT();
  const { profile } = useStore();
  const [v] = useState(() => new Animated.Value(0));
  const close = () => navigation.setParams({ welcome: undefined });
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    a.start();
    const id = setTimeout(close, STAYS_MS);
    return () => { a.stop(); clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const name = (profile?.name || '').trim().split(/\s+/)[0];
  return (
    <Pressable onPress={close} style={styles.cover} accessibilityRole="button" accessibilityLabel={t('Continue')}>
      <Animated.View style={{ alignItems: 'center', gap: 10, paddingHorizontal: 28, opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }}>
        <Logo size={72} />
        <T w="extrabold" size={30} color={colors.white} style={{ textAlign: 'center', lineHeight: 40 }}>{name ? t('Welcome, {name}!', { name }) : t('Welcome to Lango!')}</T>
        <T w="medium" size={16} color="rgba(255,255,255,0.92)" style={{ textAlign: 'center' }}>{t('Speak smarter. Learn faster.')}</T>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
