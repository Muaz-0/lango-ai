// The learner's level, as a small medal at the top of Practice: a ring around it fills as points come in, and a
// tap opens the levels (LevelSheet). When points were earned since the page was last seen, the medal gives one
// small jump and says how many. Counted from saved practice only: nothing here loads, records or calls the network.
import { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle } from 'react-native-svg';
import { T, tap } from './ui';
import { shownGain } from '@/lib/levelNews';
import type { League, Score } from '@/lib/score';
import { colors, radius, shadow, shadowLg } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';

const NATIVE = Platform.OS !== 'web';

/** The two colours of each medal, light to dark. */
export const MEDAL: Record<League, [string, string]> = {
  Bronze: ['#E0A070', '#B8743E'],
  Silver: ['#C9CFDB', '#8E97AB'],
  Gold: ['#FFD95A', '#E8A800'],
  Platinum: ['#8FDDE2', '#3E9FA9'],
  Diamond: ['#9FB0FF', '#5B6FE6'],
};

export function Medal({ league, size, locked }: { league: League; size: number; locked?: boolean }) {
  return (
    <LinearGradient colors={MEDAL[league]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={locked ? 'lock-closed' : 'star'} size={Math.round(size * (locked ? 0.4 : 0.5))} color={colors.white} />
    </LinearGradient>
  );
}

const RING = 36;
const STROKE = 3;
const R = (RING - STROKE) / 2;
const C = 2 * Math.PI * R;

/** `gained` is what was added since Practice was last looked at (0 for nothing): it shows once, then fades.
 *  `burst` is a new number for each gain, so two equal gains in a row both show. */
export function LevelChip({ score, gained, burst, onPress }: { score: Score; gained: number; burst: number; onPress: () => void }) {
  const { t } = useT();
  const reduced = useReducedMotion();
  const [jump] = useState(() => new Animated.Value(0));
  const [note] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!gained) { note.setValue(0); return; }
    note.setValue(1);
    const out = Animated.timing(note, { toValue: 0, duration: 400, delay: 2600, useNativeDriver: NATIVE });
    // Once it has faded it is done: coming back to the page does not show the same gain again.
    out.start(({ finished }) => { if (finished) shownGain(); });
    if (reduced) return () => out.stop();
    jump.setValue(0);
    const hop = Animated.spring(jump, { toValue: 1, friction: 4, tension: 140, useNativeDriver: NATIVE });
    hop.start();
    return () => { out.stop(); hop.stop(); };
  }, [gained, burst, jump, note, reduced]);
  const part = score.next ? Math.max(score.points ? 0.04 : 0, score.progress) : 1;
  return (
    <View>
      <Pressable
        onPress={() => { tap(); onPress(); }}
        accessibilityRole="button"
        accessibilityLabel={t('{league} level, {n} points. See your levels', { league: t(score.league), n: score.points })}
        style={({ pressed }) => [styles.chip, { transform: [{ scale: pressed ? 0.96 : 1 }] }]}
      >
        <View style={styles.ring}>
          <Svg width={RING} height={RING} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
            <Circle cx={RING / 2} cy={RING / 2} r={R} stroke={colors.line} strokeWidth={STROKE} fill="none" />
            <Circle cx={RING / 2} cy={RING / 2} r={R} stroke={MEDAL[score.league][1]} strokeWidth={STROKE} fill="none" strokeDasharray={`${C} ${C}`} strokeDashoffset={C * (1 - part)} strokeLinecap="round" />
          </Svg>
          <Animated.View style={{ transform: [{ scale: jump.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.35, 1] }) }] }}>
            <Medal league={score.league} size={26} />
          </Animated.View>
        </View>
        <T w="bold" size={16} numberOfLines={1}>{score.points}</T>
      </Pressable>
      {gained ? (
        <Animated.View style={[styles.note, { opacity: note }]} pointerEvents="none" accessibilityLiveRegion="polite">
          <T w="bold" size={13} color={colors.white} numberOfLines={1}>{t('+{n} points', { n: gained })}</T>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingStart: 4, paddingEnd: 14, borderRadius: radius.pill, backgroundColor: colors.card, ...shadow },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  // Dark green: white words on it are easy to read.
  note: { position: 'absolute', top: 50, end: 0, zIndex: 2, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: '#17823F', ...shadowLg },
});
