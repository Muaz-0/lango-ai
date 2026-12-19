// "Say it better": the natural version of what the learner said, then other labelled ways to say it,
// one card at a time. Swipe sideways (or use the arrows and dots) to move; the page itself does not scroll.
import { useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, tap } from './ui';
import { ListenButton } from './Voice';
import { colors, radius, shadow } from '@/lib/theme';
import { isRTL, startBorder, tr } from '@/lib/i18n';
import type { Analysis, AlternativeKind } from '@/lib/types';
import type { Target } from '@/lib/target';

const LABEL: Record<'natural' | AlternativeKind, string> = {
  natural: 'More natural',
  stronger: 'Stronger vocabulary',
  shorter: 'Shorter version',
  local: 'How locals say it',
  formal: 'More formal',
};
const ICON: Record<'natural' | AlternativeKind, keyof typeof Ionicons.glyphMap> = {
  natural: 'sparkles',
  stronger: 'barbell',
  shorter: 'cut',
  local: 'people',
  formal: 'briefcase',
};

type Slide = { kind: 'natural' | AlternativeKind; text: string; why: string };

export function SayItBetter({ a, id, target, canSpeak }: { a: Analysis; id: string; target: Target; canSpeak: boolean }) {
  const slides: Slide[] = [{ kind: 'natural', text: a.improved, why: '' }, ...(a.alternatives || []).map((x) => ({ kind: x.kind, text: x.text, why: x.why }))];
  const [index, setIndex] = useState(0);
  const [width, setWidth] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const many = slides.length > 1;

  const goTo = (i: number) => {
    const n = Math.max(0, Math.min(slides.length - 1, i));
    setIndex(n);
    scroller.current?.scrollTo({ x: n * width, animated: true });
  };
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  };

  const card = (s: Slide, i: number) => (
    <View key={i} style={[styles.slide, width ? { width } : null]} accessibilityLabel={many ? tr('Suggestion {n} of {total}', { n: i + 1, total: slides.length }) : undefined}>
      <View style={[styles.inner, { direction: isRTL() ? 'rtl' : 'ltr' }]}>
        <View style={styles.label}>
          <Ionicons name={ICON[s.kind]} size={13} color={colors.good} />
          <T w="semibold" size={12} color={colors.good}>{tr(LABEL[s.kind])}</T>
        </View>
        <T size={15} style={{ lineHeight: 24, marginTop: 8 }} content>{s.text}</T>
        {s.why ? <T size={13} color={colors.inkSoft} style={{ marginTop: 6 }}>{s.why}</T> : null}
        {i === 0 && a.romanized ? (
          <>
            <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 12 }}>{tr('HOW TO SAY IT')}</T>
            <T size={14} color={colors.inkSoft} content>{a.romanized}</T>
          </>
        ) : null}
        {i === 0 && a.meaning ? (
          <>
            <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>{tr('MEANING')}</T>
            <T size={14} color={colors.inkSoft}>{a.meaning}</T>
          </>
        ) : null}
        {canSpeak ? <ListenButton id={i === 0 ? `improved-${id}` : `alt-${id}-${i}`} text={s.text} target={target} label={tr('Hear it said naturally')} /> : null}
      </View>
    </View>
  );

  return (
    <View style={[styles.box, startBorder(4, colors.good), shadow]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {many ? (
        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onEnd}
          onScrollEndDrag={Platform.OS === 'web' ? onEnd : undefined}
          scrollEventThrottle={32}
          // Swiping right to left always moves to the next card, in every app language.
          style={{ direction: 'ltr' }}
          accessibilityRole="adjustable"
        >
          {slides.map(card)}
        </ScrollView>
      ) : (
        card(slides[0], 0)
      )}
      {many ? (
        <View style={styles.controls}>
          <Arrow icon="chevron-back" label={tr('Previous suggestion')} disabled={index === 0} onPress={() => goTo(index - 1)} />
          <View style={styles.dots}>
            {slides.map((s, i) => (
              <Pressable key={i} onPress={() => goTo(i)} hitSlop={6} accessibilityRole="button" accessibilityLabel={tr(LABEL[s.kind])} accessibilityState={{ selected: i === index }}>
                <View style={[styles.dot, i === index ? styles.dotOn : null]} />
              </Pressable>
            ))}
          </View>
          <Arrow icon="chevron-forward" label={tr('Next suggestion')} disabled={index === slides.length - 1} onPress={() => goTo(index + 1)} />
        </View>
      ) : null}
    </View>
  );
}

function Arrow({ icon, label, disabled, onPress }: { icon: 'chevron-back' | 'chevron-forward'; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} style={[styles.arrow, disabled ? { opacity: 0.3 } : null]}>
      <Ionicons name={icon} size={18} color={colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' },
  slide: { width: '100%' },
  inner: { padding: 18 },
  label: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', backgroundColor: colors.goodSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingBottom: 12, direction: 'ltr' },
  dots: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.line },
  dotOn: { width: 20, backgroundColor: colors.good },
  arrow: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cardMuted },
});
