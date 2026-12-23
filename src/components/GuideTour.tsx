// The guide: a short tour of Home, one part at a time. The pages dim, the part it talks about stays bright
// with a ring around it, and a small card says what it is and how to use it. Next, Back and Skip are all
// taps; nothing here calls the network, records or moves by itself. It lives under the Live Coach bar, so
// that sign and its off switch are never covered.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, tap } from './ui';
import { LIVE_WHERE } from './LiveCoachCard';
import { closeGuide, guideListY, guideScrollTo, measureTarget, measureView, type Box, type GuideKey, type ViewNode } from '@/lib/guide';
import { useStore } from '@/lib/store';
import { colors, radius, shadowLg, space } from '@/lib/theme';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { useT } from '@/lib/useT';
import { dirIcon } from '@/lib/i18n';

type Step = { key: GuideKey; icon: keyof typeof Ionicons.glyphMap; title: string; text: string; more?: string; inList?: boolean; round?: boolean; trim?: number };

/**
 * `inList`: the part is inside Home's list, so the list is moved to bring it into view. `round`: the part is a
 * circle (the Record button). `trim`: empty space at the top of the measured box (the card's margin), which
 * is not lit. `more`: a second, smaller line.
 */
const STEPS: Step[] = [
  { key: 'live', icon: 'radio', inList: true, title: 'Your Live Coach', text: 'The main idea of Lango. Turn it on before a meeting or a conversation. It listens while you talk, and what you said goes into your report.', more: LIVE_WHERE },
  { key: 'tab-practice', icon: 'mic', round: true, title: 'Record one conversation', text: 'The second way. Tap Record, talk, then stop. Your analysis follows.' },
  { key: 'week', icon: 'pie-chart', inList: true, trim: space.lg, title: 'Your week', text: 'Your last 7 days: speaking, sessions and practice. Tap the card to open your weekly report.' },
  { key: 'today', icon: 'today', inList: true, trim: space.md, title: 'Today', text: 'Your words today, the mistakes Lango found and your filler words.' },
  { key: 'tab-learn', icon: 'barbell', title: 'Practice', text: 'Short exercises made from your own mistakes, until you say them right.' },
  { key: 'tab-performance', icon: 'stats-chart', title: 'My performance', text: 'How you speak: today, this week and this month. Tap a colour to see your mistakes.' },
  { key: 'tab-profile', icon: 'person-circle', title: 'Profile', text: 'Your languages, your level and your settings.' },
  { key: 'guide', icon: 'compass', inList: true, title: 'This guide', text: 'Tap here any time to see it again.' },
];

const DIM = 'rgba(14,16,32,0.74)';
const PAD = 6;
/** Air around a round part. */
const ROUND_PAD = 3;
const WEB = Platform.OS === 'web';
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function GuideTour() {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const reduced = useReducedMotion();
  const pathname = usePathname();
  const { profile, patchProfile } = useStore();
  const root = useRef<ViewNode>(null);
  const cardRef = useRef<ViewNode>(null);
  const [at, setAt] = useState(0);
  /** The step whose place on screen is known. The card shows this one, so text and ring always match. */
  const [shown, setShown] = useState<{ i: number; hole: Box; w: number; h: number } | null>(null);
  /** The card's real height, so its buttons stay on screen with any text size. */
  const [cardH, setCardH] = useState(236);
  const [fade] = useState(() => new Animated.Value(0));
  const dir = useRef(1);
  const sawOne = useRef(false);
  const seen = profile?.guideSeen === true;

  /** Closes the guide. It counts as seen once a step was really shown or Skip was tapped. */
  const end = useCallback((mark = true) => {
    guideScrollTo(0);
    closeGuide();
    if (mark && !seen) patchProfile({ guideSeen: true });
  }, [seen, patchProfile]);

  // The guide belongs to Home. If another page opens under it (a notification, the keyboard), it closes.
  useEffect(() => { if (pathname !== '/home') end(sawOne.current); }, [pathname, end]);

  // Find the part of this step. One that is not on screen is passed over, in the direction of travel.
  // Runs again when the window changes size, so the ring never points at an old place.
  useEffect(() => {
    let alive = true;
    (async () => {
      const step = STEPS[at];
      const top = insets.top + 76;
      let [box, me] = await Promise.all([measureTarget(step.key), measureView(root.current)]);
      if (!alive) return;
      if (step.inList && box && me) {
        // Where the part is in the list itself, then the list is put so the part sits near the top.
        const inList = box.y - me.y + guideListY();
        const want = Math.max(0, inList - top);
        if (Math.abs(want - guideListY()) > 2) {
          if (!reduced) Animated.timing(fade, { toValue: 0, duration: 90, useNativeDriver: true }).start();
          guideScrollTo(want);
          // Twice: a slow phone may not have moved the list by the first look.
          for (let k = 0; k < 2; k++) {
            await wait(90);
            [box, me] = await Promise.all([measureTarget(step.key), measureView(root.current)]);
            if (!alive) return;
            if (box && me && Math.abs(box.y - me.y - top) < 4) break;
          }
          // A short list cannot go that far: remember where it really is.
          if (box && me) guideListY(inList - (box.y - me.y));
        }
      }
      if (!box || !me) {
        const next = at + dir.current;
        if (next < 0 || next >= STEPS.length) { if (!sawOne.current) end(false); return; }
        setAt(next);
        return;
      }
      sawOne.current = true;
      setShown({ i: at, hole: { x: box.x - me.x, y: box.y - me.y, w: box.w, h: box.h }, w: me.w, h: me.h });
      if (reduced) fade.setValue(1);
      else Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }).start();
      // Screen readers: say the step, and on the web put the keyboard on the card.
      if (WEB) (cardRef.current as unknown as { focus?: () => void } | null)?.focus?.();
      else AccessibilityInfo.announceForAccessibility(`${t(step.title)}. ${t(step.text)}`);
    })();
    return () => { alive = false; };
    // `end` and `t` are read, not followed: this runs once per step and per window size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, insets.top, reduced, fade, winW, winH]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { end(); return true; });
    return () => sub.remove();
  }, [end]);
  useEffect(() => {
    if (!WEB || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') end(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [end]);

  const go = (d: 1 | -1) => {
    tap();
    dir.current = d;
    const next = at + d;
    if (next >= STEPS.length) { end(); return; }
    if (next >= 0) setAt(next);
  };

  if (!shown) return <View ref={root} collapsable={false} style={[StyleSheet.absoluteFill, { backgroundColor: DIM }]} />;

  const step = STEPS[shown.i];
  const H = shown.h || winH;
  // The bright area: the part itself plus a little air, wherever it is. The card goes on the other side of it:
  // under a part in the upper half, over one in the lower half (the tabs at the very bottom).
  const W = shown.w || winW;
  const trim = step.trim || 0;
  const { hole } = shown;
  /** A round part: the light is a circle around its middle. */
  const d = step.round ? Math.max(hole.w, hole.h) + ROUND_PAD * 2 : 0;
  const x = d ? hole.x + hole.w / 2 - d / 2 : Math.max(4, hole.x - PAD);
  const w = d || hole.w + PAD * 2;
  const y = d ? hole.y + hole.h / 2 - d / 2 : Math.min(Math.max(insets.top + 4, hole.y + trim - PAD), Math.max(insets.top + 4, H - 40));
  const full = d || hole.h - trim + PAD * 2;
  // Below also when the card would not fit above the part without covering it (a tall part on a small screen).
  const below = y + Math.min(full, H - y) / 2 < H / 2 || y < cardH + insets.top + 22;
  // Never taller than the screen, nor, above the card, than the room the card leaves.
  const h = d || Math.max(40, Math.min(full, below ? H - y - cardH - 26 : H - y - 4));
  /** A border this wide around the circle dims the whole screen but the circle. */
  const far = Math.ceil(Math.max(W, H));
  // The card is centred and at most 520 wide; its pointer stays clear of the rounded corners.
  const cardW = Math.min(520, W - 28);
  const caretX = Math.min(Math.max(x + w / 2, (W - cardW) / 2 + 24), (W + cardW) / 2 - 24);
  const last = shown.i === STEPS.length - 1;
  const card = below ? { top: Math.max(insets.top + 8, Math.min(y + h + 14, H - cardH - 12)) } : { bottom: Math.max(Math.min(H - y + 14, H - cardH - insets.top - 8), 12) };

  return (
    <View ref={root} collapsable={false} style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} accessibilityViewIsModal role="dialog" aria-modal aria-label={t('Guide')}>
      {d ? (
        <View style={[styles.roundDim, { top: y - far, left: x - far, width: d + far * 2, height: d + far * 2, borderWidth: far, borderRadius: d / 2 + far }]} />
      ) : (
        <>
          <View style={[styles.dim, { top: 0, left: 0, right: 0, height: y }]} />
          <View style={[styles.dim, { top: y, left: 0, width: x, height: h }]} />
          <View style={[styles.dim, { top: y, left: x + w, right: 0, height: h }]} />
          <View style={[styles.dim, { top: y + h, left: 0, right: 0, bottom: 0 }]} />
        </>
      )}
      {/* The ring. Its corners cover the square corners of a square bright area. Tapping the part goes on; screen readers use the card's own buttons. */}
      <Animated.View style={[styles.ringBox, { top: y - 4, left: x - 4, width: w + 8, height: h + 8, opacity: fade }]} aria-hidden importantForAccessibility="no-hide-descendants">
        {/* Two lines, pink outside and white inside, so it shows on white parts and on pink ones. */}
        <Pressable onPress={() => go(1)} accessible={false} tabIndex={-1} style={[styles.ring, d ? { borderRadius: d / 2 + 4 } : null]}>
          <View style={[styles.ringIn, d ? { borderRadius: d / 2 + 1 } : null]} />
        </Pressable>
      </Animated.View>
      <View style={[styles.cardRow, card]} pointerEvents="box-none">
        <Animated.View ref={cardRef} tabIndex={-1} onLayout={(e) => { const v = Math.round(e.nativeEvent.layout.height); if (Math.abs(v - cardH) > 1) setCardH(v); }} style={[styles.card, { opacity: fade }]} accessibilityLiveRegion="polite">
          <View style={styles.top}>
            <View style={styles.icon}><Ionicons name={step.icon} size={18} color={colors.brand} /></View>
            <T w="bold" size={17} style={{ flex: 1 }} numberOfLines={2} accessibilityRole="header">{t(step.title)}</T>
            <T w="semibold" size={12} color={colors.inkFaint}>{shown.i + 1}/{STEPS.length}</T>
          </View>
          <T size={14} color={colors.inkSoft} style={{ marginTop: 8, lineHeight: 21 }}>{t(step.text)}</T>
          {step.more ? <T size={12} color={colors.inkFaint} style={{ marginTop: 4 }}>{t(step.more)}</T> : null}
          <View style={styles.actions}>
            <Pressable onPress={() => { tap(); end(); }} hitSlop={8} accessibilityRole="button" style={styles.skip}>
              <T w="semibold" size={14} color={colors.inkSoft}>{t('Skip')}</T>
            </Pressable>
            <View style={{ flex: 1 }} />
            {shown.i > 0 ? (
              <Pressable onPress={() => go(-1)} accessibilityRole="button" accessibilityLabel={t('Back')} style={({ pressed }) => [styles.back, { opacity: pressed ? 0.8 : 1 }]}>
                <Ionicons name={dirIcon('chevron-back')} size={18} color={colors.ink} />
              </Pressable>
            ) : null}
            <Pressable onPress={() => go(1)} accessibilityRole="button" style={({ pressed }) => [styles.next, { opacity: pressed ? 0.9 : 1 }]}>
              <T w="semibold" size={15} color={colors.white}>{t(last ? 'Done' : 'Next')}</T>
            </Pressable>
          </View>
        </Animated.View>
        {/* The card's pointer, at the part it is about. */}
        <Animated.View style={[styles.caret, below ? { top: -7 } : { bottom: -7 }, { left: caretX - 7, opacity: fade }]} pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { position: 'absolute', backgroundColor: DIM },
  // `overflow: hidden` lets iOS draw this very wide border on the GPU; without it the whole square is
  // painted into a picture in memory (over 100 MB on a phone). It has no children to clip.
  roundDim: { position: 'absolute', borderColor: DIM, overflow: 'hidden' },
  caret: { position: 'absolute', width: 14, height: 14, backgroundColor: colors.card, transform: [{ rotate: '45deg' }] },
  ringBox: { position: 'absolute' },
  ring: { flex: 1, borderWidth: 3, borderColor: colors.brand, borderRadius: 16 },
  ringIn: { flex: 1, borderWidth: 2, borderColor: colors.white, borderRadius: 13 },
  // A full-width row that centres the card, so on a wide screen it sits in the middle.
  cardRow: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 14 },
  card: { width: '100%', maxWidth: 520, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, ...shadowLg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  skip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.cardMuted, alignItems: 'center', justifyContent: 'center' },
  next: { minHeight: 44, minWidth: 96, paddingHorizontal: 20, borderRadius: radius.pill, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
