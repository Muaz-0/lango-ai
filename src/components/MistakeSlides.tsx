// The mistakes of one recording, one card at a time. Swipe (or use the arrows) to move; until the person
// touches it, it also turns by itself. Each card has both voices and a way to practise it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { AudioButton } from './AudioButton';
import { ListenButton } from './Voice';
import { useMouseSwipe } from './useMouseSwipe';
import { T, tap } from './ui';
import { isRTL } from '@/lib/i18n';
import { colors, radius, shadow } from '@/lib/theme';
import { listenSpan } from '@/lib/words';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';
import type { Target } from '@/lib/target';
import type { Session } from '@/lib/types';

const AUTO_MS = 6000;

export function MistakeSlides({ s, target, canSpeak, fixed, onPractice }: {
  s: Session;
  target: Target;
  canSpeak: boolean;
  /** Quotes already said right in practice. */
  fixed: Set<string>;
  /** Gets the index of the mistake in the session's list, so no sentence has to travel in a web address. */
  onPractice: (index: number) => void;
}) {
  const { t } = useT();
  const list = s.analysis.grammar;
  const n = list.length;
  const reduced = useReducedMotion();
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  // The first touch stops the turning for good: it never moves under someone's finger.
  const [touched, setTouched] = useState(false);
  const scroller = useRef<ScrollViewInstance>(null);
  const show = (to: number) => {
    setPage(to);
    scroller.current?.scrollTo({ x: to * width, animated: !reduced });
  };
  const go = (to: number) => { tap(); setTouched(true); show(Math.max(0, Math.min(n - 1, to))); };
  useMouseSwipe(scroller, width, (by) => go(page + by), () => setTouched(true));

  const auto = !touched && !reduced && focused && n > 1 && width > 0;
  useEffect(() => {
    if (!auto) return;
    const id = setTimeout(() => show((page + 1) % n), AUTO_MS);
    return () => clearTimeout(id);
    // show() only reads the width and the motion setting, which `auto` already covers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, page, n, width]);

  return (
    <View
      // Sees every touch without taking it from the buttons underneath.
      onStartShouldSetResponderCapture={() => { if (!touched) setTouched(true); return false; }}
      onTouchStart={() => { if (!touched) setTouched(true); }}
    >
      {/* Pages always run left to right, so swiping and the arrows agree in every app language. */}
      <View style={{ direction: 'ltr' }} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
        {width ? (
          <ScrollView
            ref={scroller}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScrollBeginDrag={() => setTouched(true)}
            onScroll={(e) => {
              // While it turns by itself the page is already known.
              if (!touched) return;
              const p = Math.round(e.nativeEvent.contentOffset.x / width);
              if (p !== page) setPage(p);
            }}
            scrollEventThrottle={32}
            accessibilityRole="adjustable"
            accessibilityLabel={t('Mistake {n} of {total}', { n: page + 1, total: n })}
          >
            {list.map((g, i) => {
              const mine = s.audio ? (s.words ? listenSpan(s.words, g.quote) ?? g.span : g.span) : null;
              const done = fixed.has(g.quote);
              return (
                <View key={i} style={{ width, paddingHorizontal: 2, paddingBottom: 6 }}>
                  {/* The pager runs left to right; the card itself reads in the app's direction. */}
                  <View style={[styles.card, { direction: isRTL() ? 'rtl' : 'ltr' }]}>
                    <View style={styles.head}>
                      <Ionicons name={done ? 'checkmark-circle' : 'close-circle'} size={22} color={done ? colors.good : colors.grammar} />
                      <T w="bold" size={15} color={done ? colors.good : colors.grammar} style={{ flex: 1 }}>{g.issue}</T>
                    </View>
                    {g.quote ? (
                      <>
                        <T w="semibold" size={11} color={colors.inkFaint} style={{ marginTop: 12 }}>{t('YOU SAID')}</T>
                        <View style={styles.line}>
                          <T size={16} color={colors.grammar} style={[styles.said, { flex: 1 }]} content>{g.quote}</T>
                          <AudioButton compact id={`slide-${s.id}-${i}`} audio={mine ? s.audio : null} start={mine?.start} end={mine?.end} label={t('Hear your mistake')} tone="bad" />
                        </View>
                      </>
                    ) : null}
                    <T w="semibold" size={11} color={colors.good} style={{ marginTop: 12 }}>{t('SAY IT LIKE THIS')}</T>
                    <View style={styles.line}>
                      <T w="bold" size={17} style={{ flex: 1, lineHeight: 25 }} content>{g.fix}</T>
                      {canSpeak ? <ListenButton compact id={`slide-fix-${s.id}-${i}`} text={g.fix} target={target} label={t('Hear the coach say it')} /> : null}
                    </View>
                    {g.tr?.text || g.explanation ? <T size={13} color={colors.inkSoft} style={{ marginTop: 10, lineHeight: 20 }}>{g.tr?.text || g.explanation}</T> : null}
                    <View style={{ flex: 1 }} />
                    <Pressable onPress={() => { tap('medium'); onPractice(i); }} accessibilityRole="button" style={({ pressed }) => [styles.practise, { opacity: pressed ? 0.9 : 1 }]}>
                      <Ionicons name="mic" size={18} color={colors.white} />
                      <T w="bold" size={15} color={colors.white}>{t('Practice this one')}</T>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        ) : null}
      </View>
      {n > 1 ? (
        <View style={styles.nav}>
          <Pressable onPress={() => go(page - 1)} disabled={page === 0} hitSlop={8} style={[styles.arrow, page === 0 && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel={t('Previous')}>
            <Ionicons name="chevron-back" size={20} color={colors.ink} />
          </Pressable>
          <T w="bold" size={13} color={colors.inkSoft}>{`${page + 1} / ${n}`}</T>
          <Pressable onPress={() => go(page + 1)} disabled={page >= n - 1} hitSlop={8} style={[styles.arrow, page >= n - 1 && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel={t('Next')}>
            <Ionicons name="chevron-forward" size={20} color={colors.ink} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, borderTopWidth: 4, borderTopColor: colors.grammar, ...shadow },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2, minHeight: 30 },
  said: { textDecorationLine: 'line-through', lineHeight: 24 },
  practise: { marginTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 46, borderRadius: radius.md, backgroundColor: colors.brand },
  nav: { direction: 'ltr', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, marginTop: 4 },
  arrow: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', ...shadow },
});
