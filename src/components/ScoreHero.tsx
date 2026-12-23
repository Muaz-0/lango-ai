// The first thing seen after a recording: the score out of 10 in a big ring that sweeps in once, the level,
// and what it was measured on. With motion reduced the ring is simply drawn full.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle } from 'react-native-svg';
import { T } from './ui';
import { colors, radius, shadow } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';

const SIZE = 172;
const STROKE = 15;
const R = (SIZE - STROKE) / 2;
const AROUND = 2 * Math.PI * R;
const SWEEP_MS = 900;

export function ScoreHero({ score, level, label, chips, date }: {
  score: number;
  level: string | null;
  label: string;
  chips: { icon: keyof typeof Ionicons.glyphMap; text: string }[];
  date: string;
}) {
  return (
    <View style={styles.card}>
      <Gauge score={score} />
      <T w="extrabold" size={21} style={{ marginTop: 12, textAlign: 'center', lineHeight: 28 }}>{label}</T>
      <Meta level={level} chips={chips} />
      <T size={12} color={colors.inkFaint} style={{ marginTop: 8 }}>{date}</T>
    </View>
  );
}

/** Only the ring redraws while it sweeps. */
function Gauge({ score }: { score: number }) {
  const { t } = useT();
  const reduced = useReducedMotion();
  const [part, setPart] = useState(0);
  useEffect(() => {
    if (reduced) return;
    let frame = 0;
    const began = Date.now();
    const step = () => {
      const x = Math.min(1, (Date.now() - began) / SWEEP_MS);
      setPart(1 - (1 - x) ** 3);
      if (x < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [reduced]);
  const shownPart = reduced ? 1 : part;
  const full = Math.max(0, Math.min(1, score / 10));
  return (
    <View style={styles.gauge} accessible accessibilityLabel={`${score.toFixed(1)} ${t('out of 10')}`}>
      <Svg width={SIZE} height={SIZE} style={styles.svg}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={colors.brandSoft} strokeWidth={STROKE} fill="none" />
        {full * shownPart > 0 ? <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={colors.brand} strokeWidth={STROKE} fill="none" strokeLinecap="round" strokeDasharray={`${AROUND} ${AROUND}`} strokeDashoffset={AROUND * (1 - full * shownPart)} /> : null}
      </Svg>
      <T w="extrabold" size={52} color={colors.ink} style={{ lineHeight: 62 }}>{(score * shownPart).toFixed(1)}</T>
      <T w="medium" size={13} color={colors.inkFaint}>{t('out of 10')}</T>
    </View>
  );
}

function Meta({ level, chips }: { level: string | null; chips: { icon: keyof typeof Ionicons.glyphMap; text: string }[] }) {
  const { t } = useT();
  return (
    <View style={styles.chips}>
      {level ? (
        <View style={[styles.chip, { backgroundColor: colors.brand }]}>
          <Ionicons name="ribbon" size={13} color={colors.white} />
          <T w="bold" size={13} color={colors.white}>{t('Level {level}', { level })}</T>
        </View>
      ) : null}
      {chips.map((c) => (
        <View key={c.text} style={styles.chip}>
          <Ionicons name={c.icon} size={13} color={colors.inkSoft} />
          <T w="medium" size={13} color={colors.inkSoft}>{c.text}</T>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.xl, paddingVertical: 22, paddingHorizontal: 16, ...shadow },
  gauge: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  svg: { position: 'absolute', transform: [{ rotate: '-90deg' }] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.cardMuted, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
});
