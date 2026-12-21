// The processing screen after a recording or a typed text. It lists only the stages Lango really goes
// through: the recording is sent and written down (one request to the speech service), then the text is
// analyzed (one request to the coach). If it takes longer than usual, it says so, so the learner never
// wonders whether the app is still working.
import { useEffect, useState } from 'react';
import { langInText, tr } from '@/lib/i18n';
import { targetName, type Target } from '@/lib/target';
import { ActivityIndicator, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Logo, T } from './ui';
import { colors } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';

export type Step = 'upload' | 'transcribe' | 'analyze';
// Upload and transcription are one request, so they are one stage on screen.
const STAGES: { keys: Step[]; label: string; title: string }[] = [
  { keys: ['upload', 'transcribe'], label: 'Preparing your transcript', title: 'Listening to your recording...' },
  { keys: ['analyze'], label: 'Analyzing your communication and finding what to improve', title: 'Analyzing your communication...' },
];

export function Analyzing({ step, textOnly, target = 'en' }: { step: Step; textOnly?: boolean; target?: Target }) {
  const reduced = useReducedMotion();
  const [spin] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [spin, reduced]);
  // After 15 seconds, say that it is still going.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(id);
  }, []);
  const scale = spin.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.1, 1] });
  const stages = textOnly ? STAGES.filter((s) => s.keys.includes('analyze')) : STAGES;
  const idx = stages.findIndex((s) => s.keys.includes(step));
  const current = stages[Math.max(0, idx)];

  return (
    <View style={[StyleSheet.absoluteFill, styles.wrap]} accessibilityViewIsModal>
      <Animated.View style={[styles.logo, { transform: [{ scale }] }]}>
        <Logo size={64} />
      </Animated.View>
      <T w="bold" size={21} style={{ marginTop: 28, textAlign: 'center', paddingHorizontal: 24 }} accessibilityLiveRegion="polite">{tr(current.title)}</T>
      <T size={14} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 24 }}>
        {slow ? tr('Still working. Longer recordings take a little more time.') : tr('Your {language} feedback usually takes a few seconds.', { language: langInText(targetName(target)) })}
      </T>
      <View style={{ marginTop: 28, gap: 14, alignSelf: 'stretch', paddingHorizontal: 40, maxWidth: 480, width: '100%', marginHorizontal: 'auto' }}>
        {stages.map((s, i) => {
          const done = i < idx;
          const active = i === idx;
          return (
            <View key={s.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              {active ? <ActivityIndicator size="small" color={colors.brand} style={{ width: 22 }} /> : <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={done ? colors.good : colors.line} />}
              <T w={active ? 'semibold' : 'regular'} size={15} color={done || active ? colors.ink : colors.inkFaint} style={{ flex: 1 }}>{tr(s.label)}</T>
            </View>
          );
        })}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Ionicons name="ellipse-outline" size={22} color={colors.line} />
          <T size={15} color={colors.inkFaint} style={{ flex: 1 }}>{tr('Your results open')}</T>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', zIndex: 50 },
  logo: { width: 112, height: 112, borderRadius: 34, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
