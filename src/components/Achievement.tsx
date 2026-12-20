// The moment after "I'm confident": the confidence is saved, checked on the device, celebrated
// lightly, and then the learner moves on to a normal recording. One animated value drives everything.
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, T, tap } from './ui';
import { useStore } from '@/lib/store';
import { skillWords } from '@/lib/skillText';
import { colors } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import type { Skill } from '@/lib/types';

const SPARKS = [[-96, -70], [92, -84], [-120, 18], [118, 6], [-58, 92], [64, 98]];
const STAY_MS = 2400;

export function Achievement({ skill, right, onDone }: { skill: Skill; right: number; onDone: () => void }) {
  const { markConfident, verifySaved } = useStore();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [a] = useState(() => new Animated.Value(0));

  const save = () => {
    markConfident(skill.id);
    verifySaved((d) => d.learning.skills.some((s) => s.id === skill.id && !!s.confidentAt)).then(setSaved);
  };
  const retry = () => { setSaved(null); save(); };
  useEffect(() => {
    tap('success');
    Animated.timing(a, { toValue: 1, duration: 700, easing: Easing.out(Easing.back(1.6)), useNativeDriver: Platform.OS !== 'web' }).start();
    save();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Move on only once the progress is really saved.
  useEffect(() => {
    if (saved !== true) return;
    const t = setTimeout(onDone, STAY_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

  return (
    <View style={styles.cover} accessibilityViewIsModal accessibilityLiveRegion="polite">
      <LinearGradient colors={[colors.violet1, colors.violet2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={styles.center}>
        <View style={styles.stage}>
          {SPARKS.map(([x, y], i) => (
            <Animated.View key={i} style={[styles.spark, { opacity: a.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 0.85] }), transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [0, x] }) }, { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, y] }) }, { scale: a }] }]}>
              <Ionicons name="sparkles" size={i % 2 ? 16 : 22} color={colors.gold} />
            </Animated.View>
          ))}
          <Animated.View style={[styles.badge, { transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }], opacity: a }]}>
            <Ionicons name="ribbon" size={54} color={colors.gold} />
          </Animated.View>
        </View>
        <T w="bold" size={28} color={colors.white} style={{ textAlign: 'center', marginTop: 26 }}>{tr("You've got this!")}</T>
        <T size={16} color="rgba(255,255,255,0.92)" style={{ textAlign: 'center', marginTop: 8, lineHeight: 24 }}>
          {tr('You are becoming more confident using "{target}" correctly.', { target: skillWords(skill) })}
        </T>
        {right > 0 ? (
          <T size={14} color="rgba(255,255,255,0.8)" style={{ textAlign: 'center', marginTop: 6 }}>
            {right === 1 ? tr('1 right answer in this practice') : tr('{n} right answers in this practice', { n: right })}
          </T>
        ) : null}
        <View style={styles.saved}>
          {saved === true ? (
            <>
              <Ionicons name="checkmark-circle" size={18} color={colors.white} />
              <T w="semibold" size={14} color={colors.white}>{tr('Your progress is saved')}</T>
            </>
          ) : saved === false ? (
            <T w="semibold" size={14} color={colors.white} style={{ textAlign: 'center' }}>{tr('We could not save this on your device.')}</T>
          ) : (
            <T size={14} color="rgba(255,255,255,0.85)">{tr('Saving your progress...')}</T>
          )}
        </View>
        {saved === false ? <Button label={tr('Try again')} icon="refresh" variant="secondary" onPress={retry} style={{ marginTop: 16, alignSelf: 'stretch' }} /> : null}
        {saved === true ? (
          <T size={13} color="rgba(255,255,255,0.8)" style={{ textAlign: 'center', marginTop: 18 }}>{tr('Next: use it in your own words in a normal recording.')}</T>
        ) : null}
        {saved !== null ? <Button label={tr('Continue')} icon="arrow-forward" variant="secondary" onPress={onDone} style={{ marginTop: 12, alignSelf: 'stretch' }} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  stage: { width: 130, height: 130, alignItems: 'center', justifyContent: 'center' },
  badge: { width: 116, height: 116, borderRadius: 58, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute' },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 22, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)' },
});
