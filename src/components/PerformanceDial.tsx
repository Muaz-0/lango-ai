// The top of My performance: one ring for each measure, each in its own colour, with its number in a row
// below. A tap on a ring or on its row opens the learner's own mistakes behind it.
import { useMemo } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { T, tap } from './ui';
import { fillerSpans } from '@/lib/analysis';
import { dirIcon } from '@/lib/i18n';
import type { mistakes, Fix } from '@/lib/performance';
import type { Target } from '@/lib/target';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

export type DialKey = 'confidence' | 'grammar' | 'fillers' | 'fluency' | 'clarity';
export type DialRow = {
  key: DialKey;
  title: string;
  color: string;
  /** How full the ring is, out of 10. Null draws an empty ring. */
  ring: number | null;
  value: number | null;
  unit: string;
  change: number | null;
};
type Found = ReturnType<typeof mistakes>;

export function PerformanceDial({ rows, open, onOpen, found, target, example, note }: {
  rows: DialRow[];
  open: DialKey | null;
  onOpen: (key: DialKey | null) => void;
  found: Found;
  target: Target;
  /** Sample data: nothing leads to a page of the learner's own. */
  example: boolean;
  note: string;
}) {
  const { t } = useT();
  const narrow = useWindowDimensions().width < 360;
  const SIZE = narrow ? 190 : 220;
  const STROKE = narrow ? 12 : 14;
  const STEP = narrow ? 15 : 17;
  const pick = (key: DialKey) => { tap(); onOpen(open === key ? null : key); };
  // Which ring was touched, from how far the finger is from the middle.
  const touch = (e: GestureResponderEvent) => {
    const n = e.nativeEvent as { locationX?: number; locationY?: number; offsetX?: number; offsetY?: number };
    const x = n.locationX ?? n.offsetX;
    const y = n.locationY ?? n.offsetY;
    if (x == null || y == null) return;
    const far = Math.hypot(x - SIZE / 2, y - SIZE / 2);
    if (far > SIZE / 2) return;
    const i = Math.round((SIZE / 2 - STROKE / 2 - far) / STEP);
    const row = rows[Math.max(0, i)];
    if (row) pick(row.key);
  };
  return (
    <View style={styles.card}>
      {/* The rows below say the same to a screen reader, so the drawing is hidden from it. */}
      <Pressable onPress={touch} accessible={false} tabIndex={-1} style={{ alignSelf: 'center', width: SIZE, height: SIZE }} aria-hidden>
        <View pointerEvents="none">
          <Svg width={SIZE} height={SIZE} style={{ transform: [{ rotate: '-90deg' }] }}>
            {rows.map((r, i) => {
              const radiusOf = SIZE / 2 - STROKE / 2 - i * STEP;
              const around = 2 * Math.PI * radiusOf;
              const part = r.ring == null ? 0 : Math.max(0.02, Math.min(1, r.ring / 10));
              const faded = open && open !== r.key ? 0.25 : 1;
              return [
                <Circle key={`${r.key}-t`} cx={SIZE / 2} cy={SIZE / 2} r={radiusOf} stroke={r.color} strokeOpacity={0.14 * faded} strokeWidth={STROKE} fill="none" />,
                part ? <Circle key={r.key} cx={SIZE / 2} cy={SIZE / 2} r={radiusOf} stroke={r.color} strokeOpacity={faded} strokeWidth={STROKE} fill="none" strokeLinecap="round" strokeDasharray={`${around} ${around}`} strokeDashoffset={around * (1 - part)} /> : null,
              ];
            })}
          </Svg>
        </View>
      </Pressable>
      <T size={12} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 10 }}>{t('Tap a colour to see your mistakes.')}</T>
      <View style={{ marginTop: 6 }}>
        {rows.map((r) => {
          const shown = open === r.key;
          return (
            <View key={r.key} style={[styles.item, shown && { borderColor: r.color }]}>
              <Pressable onPress={() => pick(r.key)} accessibilityRole="button" accessibilityState={{ expanded: shown }} accessibilityLabel={`${t(r.title)}: ${r.value ?? '-'} ${r.unit}`} style={styles.row}>
                <View style={[styles.dot, { backgroundColor: r.color }]} />
                <T w="semibold" size={14} style={{ flex: 1, minWidth: 0 }}>{t(r.title)}</T>
                {r.change && !narrow ? <T w="bold" size={11} color={r.change > 0 ? colors.good : colors.grammar}>{`${r.change > 0 ? '▲' : '▼'} ${Math.abs(r.change)}`}</T> : null}
                <T w="extrabold" size={19} style={{ lineHeight: 24 }}>{r.value == null ? '-' : r.value}</T>
                <T size={11} color={colors.inkFaint}>{r.unit}</T>
                <Ionicons name={shown ? 'chevron-up' : 'chevron-down'} size={16} color={colors.inkFaint} />
              </Pressable>
              {shown ? <Detail kind={r.key} found={found} target={target} example={example} /> : null}
            </View>
          );
        })}
      </View>
      <T size={11} color={colors.inkFaint} style={{ marginTop: 6, lineHeight: 16 }}>{note}</T>
    </View>
  );
}

/** The sentences of the latest recordings that had a filler word in them, three at most. */
function sentences(found: Found, target: Target) {
  const out: { key: string; id: string; parts: ReturnType<typeof fillerSpans> }[] = [];
  for (const s of found.hesitated) {
    const list = s.text.split(/(?<=[.!?؟])\s+/);
    for (let i = 0; i < list.length && out.length < 3; i++) {
      const parts = fillerSpans(list[i], target);
      if (parts.some((p) => p.filler)) out.push({ key: `${s.id}-${i}`, id: s.id, parts });
    }
    if (out.length >= 3) break;
  }
  return out;
}

function Detail({ kind, found, target, example }: { kind: DialKey; found: Found; target: Target; example: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const said = useMemo(() => (kind === 'fluency' ? sentences(found, target) : []), [kind, found, target]);
  const session = (id: string) => (example ? undefined : () => { tap(); router.push({ pathname: '/session/[id]', params: { id } }); });

  const chips = kind === 'fillers' || kind === 'confidence' ? found.fillers.slice(0, kind === 'fillers' ? 8 : 4) : [];
  const fixes: Fix[] = kind === 'grammar' ? found.grammar.slice(0, 4) : kind === 'clarity' ? found.clearer.slice(0, 4) : kind === 'confidence' ? found.grammar.slice(0, 2) : [];
  const more = kind === 'fillers' ? 'fillers' : kind === 'grammar' ? 'grammar' : kind === 'clarity' ? 'vocabulary' : null;
  const nothing = !chips.length && !fixes.length && !said.length;
  // Praise only for a real zero. A score with no example to show says just that.
  const clean = (kind === 'fillers' && found.fillerTotal === 0) || (kind === 'grammar' && !found.grammar.length);
  const empty = !found.words ? 'Record something to see it here.' : clean ? 'Nothing found here. Nice job!' : 'No example to show for this one.';

  return (
    <View style={styles.detail}>
      {kind === 'confidence' && found.words ? (
        <T size={13} color={colors.inkSoft}>{t('Grammar fixes: {g}. Filler words: {f}. Words spoken: {w}.', { g: found.grammar.length, f: found.fillerTotal, w: found.words })}</T>
      ) : null}
      {chips.length ? (
        <View style={styles.chips}>
          {chips.map((f) => (
            <View key={f.word} style={styles.chip}><T w="semibold" size={13} content>{`${f.word} ×${f.count}`}</T></View>
          ))}
        </View>
      ) : null}
      {fixes.map((f, i) => (
        <Pressable key={`${f.sessionId}-${i}`} onPress={session(f.sessionId)} accessibilityRole={example ? undefined : 'button'} style={styles.fix}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={13} color={colors.inkSoft} style={{ textDecorationLine: 'line-through' }} content>{f.quote}</T>
            <T w="semibold" size={14} content>{f.fix}</T>
          </View>
          {example ? null : <Ionicons name={dirIcon('chevron-forward')} size={16} color={colors.inkFaint} />}
        </Pressable>
      ))}
      {said.map((s) => (
        <Pressable key={s.key} onPress={session(s.id)} accessibilityRole={example ? undefined : 'button'} style={styles.fix}>
          <T size={14} style={{ flex: 1, minWidth: 0 }} content>
            {s.parts.map((p, i) => <T key={i} size={14} w={p.filler ? 'bold' : 'regular'} style={p.filler ? { backgroundColor: colors.fillerMark } : null} content>{p.text}</T>)}
          </T>
        </Pressable>
      ))}
      {nothing ? <T size={13} color={colors.inkSoft}>{t(empty)}</T> : null}
      {more && !nothing && !example ? (
        <Pressable onPress={() => { tap(); router.push({ pathname: '/mistakes/[kind]', params: { kind: more } }); }} accessibilityRole="button" style={styles.more}>
          <T w="bold" size={13} color={colors.brand}>{t('See all')}</T>
          <Ionicons name={dirIcon('arrow-forward')} size={15} color={colors.brand} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, marginTop: 12, ...shadow },
  item: { borderWidth: 1.5, borderColor: 'transparent', borderRadius: radius.md, paddingHorizontal: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  detail: { paddingBottom: 10, gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.fillerSoft, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  fix: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.cardMuted, borderRadius: radius.sm, padding: 10 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40 },
});
