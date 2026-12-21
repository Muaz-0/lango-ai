import { useEffect, useState } from 'react';
import { langInText, tr } from '@/lib/i18n';
import { targetName, type Target } from '@/lib/target';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Logo, T } from './ui';
import { colors } from '@/lib/theme';

export type Step = 'upload' | 'transcribe' | 'analyze';
const STEPS: { key: Step; label: string }[] = [
  { key: 'upload', label: 'Uploading your recording' },
  { key: 'transcribe', label: 'Turning speech into text' },
  { key: 'analyze', label: '' },
];

// A sample has no recording to upload or transcribe, so it shows its own first step instead.
const SAMPLE_STEPS: { key: Step | 'sample'; label: string }[] = [
  { key: 'sample', label: 'Loading a sample' },
  { key: 'analyze', label: '' },
];

export function Analyzing({ step, textOnly, sample, target = 'en' }: { step: Step; textOnly?: boolean; sample?: boolean; target?: Target }) {
  const [spin] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [spin]);
  const scale = spin.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.1, 1] });
  const steps: { key: Step | 'sample'; label: string }[] = textOnly ? STEPS.filter((s) => s.key === 'analyze') : sample ? SAMPLE_STEPS : STEPS;
  const idx = steps.findIndex((s) => s.key === step);

  return (
    <View style={[StyleSheet.absoluteFill, styles.wrap]}>
      <Animated.View style={[styles.logo, { transform: [{ scale }] }]}>
        <Logo size={64} />
      </Animated.View>
      <T w="bold" size={21} style={{ marginTop: 28 }}>{tr('Analyzing your {language}...', { language: langInText(targetName(target)) })}</T>
      <T size={14} color={colors.inkSoft} style={{ marginTop: 4 }}>{tr('This usually takes a few seconds')}</T>
      <View style={{ marginTop: 28, gap: 14, alignSelf: 'stretch', paddingHorizontal: 40 }}>
        {steps.map((s, i) => {
          const done = i < idx;
          const active = i === idx;
          return (
            <View key={s.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Ionicons name={done ? 'checkmark-circle' : active ? 'ellipse' : 'ellipse-outline'} size={22} color={done ? colors.good : active ? colors.brand : colors.line} />
              <T w={active ? 'semibold' : 'regular'} size={15} color={done || active ? colors.ink : colors.inkFaint}>{s.key === 'analyze' ? tr('Coaching your {language}', { language: langInText(targetName(target)) }) : tr(s.label)}</T>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', zIndex: 50 },
  logo: { width: 112, height: 112, borderRadius: 34, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
