// "Your week" on Home: three rings (speaking time, sessions, practice answers) for the last seven days,
// the days that had a session, and the way into the weekly report.
// A ring closes against the learner's own last week: full means last week was matched. With no last
// week there is nothing to compare with, so the ring stays open and no percentage is shown.
// The numbers come in already counted (src/lib/week.ts, memoised by the screen); this file only draws.
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from '@/components/ui';
import { colors, radius, shadow, space } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';
import { dayLetter, dirIcon, ltr } from '@/lib/i18n';
import type { DayDot, Ring, RingKey } from '@/lib/week';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
type Icon = keyof typeof Ionicons.glyphMap;

const LOOK: Record<RingKey, { color: string; soft: string; icon: Icon; label: string }> = {
  speaking: { color: colors.brand, soft: colors.brandSoft, icon: 'mic', label: 'Speaking' },
  sessions: { color: colors.orange, soft: colors.orangeSoft, icon: 'albums', label: 'Sessions' },
  practice: { color: colors.good, soft: colors.goodSoft, icon: 'barbell', label: 'Practice' },
};

const SIZE = 68;
const STROKE = 7;
const R = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * R;

type Props = {
  rings: Ring[];
  days: DayDot[];
  /** Something was recorded or practised in the last seven days. */
  started: boolean;
  /** The week before has something to compare with. */
  hasBefore: boolean;
  onOpen: () => void;
};

export function WeekRings({ rings, days, started, hasBefore, onOpen }: Props) {
  const { t } = useT();
  const reduced = useReducedMotion();
  const [p] = useState(() => new Animated.Value(0));
  const fills = rings.map((r) => r.fill ?? 0).join('|');
  // The rings draw once when the numbers arrive or change. No loop; with reduced motion they are simply there.
  useEffect(() => {
    if (reduced) { p.setValue(1); return; }
    p.setValue(0);
    const run = Animated.timing(p, { toValue: 1, duration: 900, delay: 120, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    run.start();
    return () => run.stop();
  }, [fills, reduced, p]);

  const note = started
    ? hasBefore ? 'A full ring means you matched last week.' : 'Your first week. Next week your rings fill against this one.'
    : hasBefore ? 'Nothing in the last 7 days yet. One short recording starts your rings.' : 'Your first week: record once to start your rings';
  const said = rings.map((r) => `${t(LOOK[r.key].label)}: ${valueText(r, t)}${r.before != null ? `, ${deltaText(r, t)} ${t('vs last week')}` : ''}`).join('. ');

  return (
    <Pressable
      onPress={() => { tap(); onOpen(); }}
      accessibilityRole="button"
      accessibilityLabel={`${t('Your week')}. ${said}. ${t(note)} ${t('View Weekly Report')}`}
      style={({ pressed }) => [styles.card, { opacity: pressed ? 0.94 : 1 }]}
    >
      <View style={styles.top}>
        <T w="bold" size={17}>{t('Your week')}</T>
        <T w="medium" size={12} color={colors.inkFaint} numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>{t(hasBefore ? 'Last 7 days vs last week' : 'Last 7 days')}</T>
      </View>

      <View style={styles.rings}>
        {rings.map((r) => {
          const look = LOOK[r.key];
          const delta = r.before == null ? 0 : shown(r, r.value) - shown(r, r.before);
          return (
            <View key={r.key} style={styles.ringCol}>
              <View style={styles.ringBox}>
                <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ transform: [{ rotate: '-90deg' }] }}>
                  <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={look.soft} strokeWidth={STROKE} fill="none" />
                  {r.fill ? (
                    <AnimatedCircle
                      cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={look.color} strokeWidth={STROKE} fill="none" strokeLinecap="round"
                      strokeDasharray={`${LENGTH} ${LENGTH}`}
                      strokeDashoffset={p.interpolate({ inputRange: [0, 1], outputRange: [LENGTH, LENGTH * (1 - r.fill)] })}
                    />
                  ) : null}
                </Svg>
                <View style={styles.ringMid} pointerEvents="none">
                  {r.value > 0
                    ? <T w="bold" size={15} color={colors.ink} numberOfLines={1} style={{ lineHeight: 19 }}>{ltr(String(shown(r, r.value)))}</T>
                    : <Ionicons name={look.icon} size={20} color={look.color} />}
                  {r.value > 0 && r.key === 'speaking' ? <T w="medium" size={10} color={colors.inkFaint} style={{ lineHeight: 12 }}>{t(unit(r))}</T> : null}
                </View>
              </View>
              <T w="semibold" size={12} numberOfLines={1} style={{ marginTop: 6 }}>{t(look.label)}</T>
              {r.before != null ? (
                <View style={styles.delta}>
                  {delta ? <Ionicons name={delta > 0 ? 'arrow-up' : 'arrow-down'} size={11} color={delta > 0 ? colors.good : colors.inkSoft} /> : null}
                  <T w="medium" size={11} color={delta > 0 ? colors.good : colors.inkSoft} numberOfLines={1}>{deltaText(r, t)}</T>
                </View>
              ) : hasBefore ? (
                <T size={10} color={colors.inkFaint} numberOfLines={2} style={{ textAlign: 'center', lineHeight: 13, marginTop: 1 }}>{t('None last week')}</T>
              ) : null}
            </View>
          );
        })}
      </View>

      <T size={12} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: space.sm }}>{t(note)}</T>

      <View style={styles.days}>
        {days.map((d) => (
          <View key={d.start} style={styles.dayCol}>
            <View style={[styles.dot, d.sessions > 0 ? styles.dotOn : null, d.isToday && !d.sessions ? styles.dotToday : null]}>
              {d.sessions > 0 ? <Ionicons name="checkmark" size={11} color={colors.white} /> : null}
            </View>
            <T w={d.isToday ? 'bold' : 'medium'} size={10} color={d.isToday ? colors.ink : colors.inkFaint} style={{ marginTop: 3, lineHeight: 13 }}>{dayLetter(d.day)}</T>
          </View>
        ))}
      </View>

      <View style={styles.action}>
        <T w="semibold" size={14} color={colors.brand}>{t('View Weekly Report')}</T>
        <Ionicons name={dirIcon('chevron-forward')} size={16} color={colors.brand} />
      </View>
    </Pressable>
  );
}

type Tr = (s: string, vars?: Record<string, string | number>) => string;

/** Speaking is shown in minutes once both weeks reach a minute, otherwise in seconds. The other rings are plain counts. */
const inMinutes = (r: Ring) => r.key === 'speaking' && Math.max(r.value, r.before ?? 0) >= 60;
const shown = (r: Ring, v: number) => (r.key !== 'speaking' ? v : inMinutes(r) ? Math.round(v / 60) : v);
const unit = (r: Ring) => (inMinutes(r) ? 'min' : 'sec');

function valueText(r: Ring, t: Tr): string {
  const n = shown(r, r.value);
  return r.key === 'speaking' ? `${n} ${t(unit(r))}` : String(n);
}

/** The change since last week in the ring's own unit: "+4 min", "-1", or "Same". Only called when there is a last week. */
function deltaText(r: Ring, t: Tr): string {
  const d = shown(r, r.value) - shown(r, r.before ?? 0);
  if (!d) return t('Same');
  const n = ltr(`${d > 0 ? '+' : '\u2212'}${Math.abs(d)}`);
  return r.key === 'speaking' ? `${n} ${t(unit(r))}` : n;
}

const styles = StyleSheet.create({
  card: { marginTop: space.lg, backgroundColor: colors.card, borderRadius: radius.xl, padding: space.lg, ...shadow },
  top: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  rings: { flexDirection: 'row', marginTop: space.md },
  ringCol: { flex: 1, alignItems: 'center', minWidth: 0 },
  ringBox: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  ringMid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  delta: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 1 },
  days: { flexDirection: 'row', marginTop: space.md, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  dayCol: { flex: 1, alignItems: 'center' },
  dot: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.cardMuted, alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: colors.brand },
  dotToday: { borderWidth: 1.5, borderColor: colors.brand, backgroundColor: colors.card },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: space.md, paddingVertical: 10, borderRadius: radius.pill, backgroundColor: colors.brandSoft },
});
