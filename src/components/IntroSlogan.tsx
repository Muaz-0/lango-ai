// The last page of the introduction: the Lango mark and its slogan, then the idea in a few words that arrive
// one after another, the old way struck out and the new one dropping into its place. Words only: nothing here
// is about the person. With motion reduced everything is shown at once.
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { Logo, T } from './ui';
import { colors } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';

const NATIVE = Platform.OS !== 'web';
/** When each thing arrives, in ms after the page opens. */
const AT = [0, 450, 1500, 2150, 2800, 3450, 4500];
const WORDS = ['Speak.', 'Make mistakes.', 'Learn.'];

export function IntroSlogan() {
  const { t } = useT();
  const reduced = useReducedMotion();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (reduced) return;
    const ids = AT.map((ms, k) => setTimeout(() => setN(k + 1), ms));
    return () => ids.forEach(clearTimeout);
  }, [reduced]);
  const stage = reduced ? AT.length : n;
  return (
    <View style={styles.page}>
      <Rise on={stage >= 1} from={0} grow>
        <View style={styles.mark}><Logo size={92} color={colors.brand} accent={colors.white} /></View>
      </Rise>
      <Rise on={stage >= 2}>
        <T w="extrabold" size={36} color={colors.white} style={{ textAlign: 'center', lineHeight: 44, marginTop: 14 }}>Lango AI</T>
        <T w="semibold" size={18} color="rgba(255,255,255,0.92)" style={{ textAlign: 'center', marginTop: 4 }}>{t('Speak smarter. Learn faster.')}</T>
      </Rise>
      <View style={styles.words}>
        {WORDS.map((w, k) => (
          <Rise key={w} on={stage >= 3 + k}>
            <T w="extrabold" size={27} color={colors.white} style={{ textAlign: 'center', lineHeight: 36 }}>{t(w)}</T>
          </Rise>
        ))}
        {/* The swap: the worried way is struck out, the confident one takes its place. */}
        <Rise on={stage >= 6}>
          <T w="bold" size={20} color="rgba(255,255,255,0.65)" style={[styles.old, { opacity: stage >= 7 ? 0.7 : 1, textDecorationLine: stage >= 7 ? 'line-through' : 'none' }]}>{t('Speak with fear.')}</T>
        </Rise>
        <Rise on={stage >= 7} grow>
          <View style={styles.pill}><T w="extrabold" size={24} color={colors.brand} style={{ textAlign: 'center' }}>{t('Speak with confidence.')}</T></View>
        </Rise>
      </View>
    </View>
  );
}

/** Fades and rises into place when `on` turns true. It holds its room before that, so nothing jumps. */
function Rise({ on, children, from = 18, grow }: { on: boolean; children: React.ReactNode; from?: number; grow?: boolean }) {
  const [v] = useState(() => new Animated.Value(on ? 1 : 0));
  useEffect(() => {
    if (!on) return;
    const a = Animated.timing(v, { toValue: 1, duration: 520, easing: Easing.out(Easing.back(1.4)), useNativeDriver: NATIVE });
    a.start();
    return () => a.stop();
  }, [on, v]);
  return (
    <Animated.View style={{ alignItems: 'center', opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }, { scale: grow ? v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) : 1 }] }}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 16 },
  mark: { width: 132, height: 132, borderRadius: 40, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  words: { marginTop: 30, gap: 4, alignItems: 'center' },
  old: { marginTop: 14, textAlign: 'center' },
  pill: { marginTop: 8, backgroundColor: colors.white, borderRadius: 999, paddingHorizontal: 22, paddingVertical: 12 },
});
