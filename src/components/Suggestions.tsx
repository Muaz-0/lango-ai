// Other ways to say each of the learner's sentences, one card at a time. Swipe left and right
// (or use the arrows) to see how the same idea sounds more natural, shorter, more professional...
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Card, T, tap } from './ui';
import { ListenButton } from './Voice';
import { colors, radius } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import type { Target } from '@/lib/target';
import type { Rephrase, RephraseStyle } from '@/lib/types';

const STYLE: Record<RephraseStyle, { label: string; icon: string; color: string; bg: string }> = {
  natural: { label: 'More natural', icon: 'leaf-outline', color: colors.good, bg: colors.goodSoft },
  professional: { label: 'More professional', icon: 'briefcase-outline', color: colors.accent, bg: colors.accentSoft },
  shorter: { label: 'Shorter', icon: 'cut-outline', color: colors.filler, bg: colors.fillerSoft },
  vocabulary: { label: 'Better vocabulary', icon: 'book-outline', color: colors.vocab, bg: colors.vocabSoft },
  fluent: { label: 'More fluent', icon: 'water-outline', color: colors.pron, bg: colors.pronSoft },
  everyday: { label: 'Everyday', icon: 'chatbubble-ellipses-outline', color: colors.brand, bg: colors.brandSoft },
};

export function styleLabel(s: RephraseStyle, target: Target) {
  if (s === 'everyday') return target === 'en' ? tr('Everyday American English') : tr('Everyday speech');
  return tr(STYLE[s]?.label || 'More natural');
}

export function Suggestions({ list, target, canSpeak, idBase }: { list: Rephrase[]; target: Target; canSpeak: boolean; idBase: string }) {
  return (
    <>
      {list.map((r, i) => <SentenceSwiper key={i} r={r} target={target} canSpeak={canSpeak} id={`${idBase}-${i}`} />)}
    </>
  );
}

function SentenceSwiper({ r, target, canSpeak, id }: { r: Rephrase; target: Target; canSpeak: boolean; id: string }) {
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const n = r.options.length;
  const go = (p: number) => {
    const to = Math.max(0, Math.min(n - 1, p));
    tap();
    setPage(to);
    scroller.current?.scrollTo({ x: to * width, animated: true });
  };
  // Touch screens swipe natively. With a mouse, a drag left or right turns the page too.
  const goRef = useRef(go);
  useEffect(() => { goRef.current = go; });
  const pageRef = useRef(page);
  useEffect(() => { pageRef.current = page; }, [page]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !width) return;
    const node = (scroller.current as any)?.getScrollableNode?.() as HTMLElement | undefined;
    if (!node) return;
    let startX: number | null = null;
    const down = (e: PointerEvent) => { if (e.pointerType === 'mouse') startX = e.clientX; };
    const up = (e: PointerEvent) => {
      if (startX == null) return;
      const dx = e.clientX - startX;
      startX = null;
      if (Math.abs(dx) > 40) goRef.current(pageRef.current + (dx < 0 ? 1 : -1));
    };
    node.style.userSelect = 'none';
    node.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    return () => { node.removeEventListener('pointerdown', down); window.removeEventListener('pointerup', up); };
  }, [width]);
  return (
    <Card style={{ marginBottom: 12, padding: 0, overflow: 'hidden' }}>
      <View style={{ padding: 16, paddingBottom: 8 }}>
        <T w="semibold" size={11} color={colors.inkFaint}>{tr('YOU SAID')}</T>
        <T size={14} color={colors.inkSoft} content>{r.quote}</T>
      </View>
      {/* Pages always run left to right, so swiping and the arrows agree in every app language. */}
      <View style={{ direction: 'ltr' }} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
        {width ? (
          <ScrollView
            ref={scroller}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
            onScroll={(e) => {
              const p = Math.round(e.nativeEvent.contentOffset.x / width);
              if (p !== page) setPage(p);
            }}
            scrollEventThrottle={32}
            accessibilityRole="adjustable"
            accessibilityLabel={tr('Other ways to say it, {n} of {total}', { n: page + 1, total: n })}
          >
            {r.options.map((o, k) => {
              const st = STYLE[o.style] || STYLE.natural;
              return (
                <View key={k} style={{ width, paddingHorizontal: 16, paddingBottom: 6 }}>
                  <View style={[styles.slide, { backgroundColor: st.bg }]}>
                    <View style={styles.tag}>
                      <Ionicons name={st.icon as any} size={14} color={st.color} />
                      <T w="semibold" size={12} color={st.color}>{styleLabel(o.style, target)}</T>
                    </View>
                    <T w="medium" size={16} style={{ marginTop: 8, lineHeight: 24 }} content>{o.text}</T>
                    {canSpeak ? <View style={{ marginTop: 10, alignSelf: 'flex-start' }}><ListenButton id={`${id}-${k}`} text={o.text} target={target} compact /></View> : null}
                  </View>
                </View>
              );
            })}
          </ScrollView>
        ) : null}
      </View>
      <View style={[styles.nav, { direction: 'ltr' }]}>
        <Pressable onPress={() => go(page - 1)} disabled={page === 0} hitSlop={10} style={[styles.arrow, page === 0 && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel={tr('Previous')}>
          <Ionicons name="chevron-back" size={18} color={colors.ink} />
        </Pressable>
        <View style={styles.dots}>
          {r.options.map((_, k) => <View key={k} style={[styles.dot, k === page && styles.dotOn]} />)}
        </View>
        <Pressable onPress={() => go(page + 1)} disabled={page >= n - 1} hitSlop={10} style={[styles.arrow, page >= n - 1 && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel={tr('Next')}>
          <Ionicons name="chevron-forward" size={18} color={colors.ink} />
        </Pressable>
      </View>
      {page === 0 && n > 1 ? <T size={11} color={colors.inkFaint} style={{ textAlign: 'center', marginBottom: 10 }}>{tr('Swipe for {n} more ways', { n: n - 1 })}</T> : <View style={{ height: 10 }} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  slide: { borderRadius: radius.md, padding: 14, minHeight: 120 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.white, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 4 },
  arrow: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.cardMuted, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.line },
  dotOn: { width: 20, backgroundColor: colors.brand },
});
