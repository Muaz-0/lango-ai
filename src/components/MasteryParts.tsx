// Building blocks of Paragraph Mastery: marked text, players for the learner's own recordings, and hints.
import { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, fmtTime, tap } from './ui';
import { colors, radius } from '@/lib/theme';
import { ltr, tr } from '@/lib/i18n';
import { useT } from '@/lib/useT';
import { audioSource } from '@/lib/audioStore';
import { playClip, seekClip, usePlayback } from '@/lib/playback';
import { clueFor, markFix, type Piece } from '@/lib/mastery';
import type { MasteryItem, SavedAudio } from '@/lib/types';

/* ------------------------------------------------------------------ */
/* Marked text                                                          */
/* ------------------------------------------------------------------ */

export type Tone = 'mistake' | 'fix' | 'pending' | 'unsure' | 'done' | 'old';
const TONE: Record<Tone, { fg: string; bg: string; line?: TextStyle['textDecorationLine'] }> = {
  mistake: { fg: colors.grammar, bg: colors.grammarSoft },
  pending: { fg: colors.grammar, bg: colors.grammarSoft },
  old: { fg: colors.grammar, bg: colors.grammarSoft, line: 'underline' },
  unsure: { fg: colors.goldInk, bg: colors.goldSoft },
  fix: { fg: colors.goodInk, bg: colors.goodSoft },
  done: { fg: colors.goodInk, bg: colors.goodSoft },
};
const fade = Platform.OS === 'web' ? ({ transitionProperty: 'background-color, color', transitionDuration: '450ms' } as object) : null;

/**
 * Text with marked words. `toneOf` gives the colour of each marked piece. A symbol after each marked
 * piece says the same as the colour, for people who do not see it.
 */
export function Marked({ pieces, toneOf, size = 16, style, highlight, swap }: {
  pieces: Piece[]; toneOf: (p: Piece) => Tone | null; size?: number; style?: StyleProp<TextStyle>; highlight?: (p: Piece) => boolean;
  /** Text to show instead of a marked piece (the corrected words once confirmed); `strike` for a removed word. */
  swap?: (p: Piece) => { text: string; strike?: boolean } | null;
}) {
  return (
    <T content size={size} style={[{ lineHeight: Math.round(size * 1.75) }, style]}>
      {pieces.map((p, i) => {
        const tone = p.changed || p.item ? toneOf(p) : null;
        const lit = highlight?.(p);
        if (!tone) return <T key={i} content size={size} style={lit ? styles.current : null}>{p.text}</T>;
        const c = TONE[tone];
        const sym = tone === 'done' || tone === 'fix' ? ' ✓' : tone === 'unsure' ? ' ?' : '';
        const sw = p.changed ? swap?.(p) : null;
        const shown = sw ? p.text.replace(p.text.trim(), sw.text) : p.text;
        return (
          <T key={i} content w={p.changed ? 'semibold' : 'regular'} size={size} color={p.changed ? c.fg : colors.ink} style={[p.changed ? { backgroundColor: c.bg, textDecorationLine: sw?.strike ? 'line-through' : c.line } : null, lit ? styles.current : null, fade]}>
            {shown}
            {p.changed && sym ? <T size={size - 3} w="bold" color={c.fg}>{sym}</T> : null}
          </T>
        );
      })}
    </T>
  );
}

/* ------------------------------------------------------------------ */
/* Players                                                              */
/* ------------------------------------------------------------------ */

/** Resolves a saved recording (or a fresh file) to something the player can open. */
function useSource(audio: SavedAudio | null | undefined, uri?: string | null) {
  const [src, setSrc] = useState<string | null | undefined>(uri ?? undefined);
  useEffect(() => {
    let live = true;
    if (uri) return;
    audioSource(audio).then((u) => live && setSrc(u));
    return () => {
      live = false;
    };
  }, [audio, uri]);
  return uri ?? src;
}

/**
 * A small play button for part of a recording. `start`/`end` in seconds; without them the whole file.
 * Shows the clip length and a thin progress line.
 */
export function ClipButton({ id, audio, uri, start = 0, end, label, color = colors.brand, style }: {
  id: string; audio?: SavedAudio | null; uri?: string | null; start?: number; end?: number | null; label: string; color?: string; style?: StyleProp<ViewStyle>;
}) {
  const { t } = useT();
  const src = useSource(audio, uri);
  const p = usePlayback();
  const mine = p.id === id;
  const playing = mine && p.playing;
  const missing = src === null || (mine && p.error === 'missing');
  const len = end != null ? Math.max(0, end - start) : audio?.duration ?? null;
  const prog = mine && p.end > p.start ? Math.max(0, Math.min(1, (p.pos - p.start) / (p.end - p.start))) : 0;
  return (
    <Pressable
      onPress={() => { tap(); playClip(id, src ?? null, start, end ?? null); }}
      disabled={missing || src === undefined}
      accessibilityRole="button"
      accessibilityLabel={`${label}${playing ? `, ${tr('Pause')}` : ''}`}
      style={({ pressed }) => [styles.clip, { borderColor: color + '55', opacity: missing ? 0.5 : pressed ? 0.8 : 1 }, style]}
    >
      <View style={[styles.clipIcon, { backgroundColor: color }]}>
        <Ionicons name={mine && p.loading ? 'hourglass' : playing ? 'pause' : 'play'} size={15} color={colors.white} />
      </View>
      <View style={{ flexShrink: 1 }}>
        <T w="semibold" size={13} color={missing ? colors.inkFaint : color}>{missing ? t('Recording not on this device') : label}</T>
        {len != null && !missing ? <T size={11} color={colors.inkFaint}>{ltr(fmtTime(Math.max(1, Math.round(len))))}</T> : null}
      </View>
      {mine && prog > 0 ? <View style={[styles.clipProg, { width: `${prog * 100}%`, backgroundColor: color }]} /> : null}
    </Pressable>
  );
}

/** A full player for a whole recording: play/pause, a progress bar you can tap, the time and replay. */
export function FullPlayer({ id, audio, uri, title, subtitle, color = colors.brand, active, onFocus }: {
  id: string; audio?: SavedAudio | null; uri?: string | null; title: string; subtitle?: string; color?: string; active?: boolean; onFocus?: () => void;
}) {
  const { t } = useT();
  const src = useSource(audio, uri);
  const p = usePlayback();
  const mine = p.id === id;
  const playing = mine && p.playing;
  const total = mine && p.end ? p.end : audio?.duration ?? 0;
  const pos = mine ? p.pos : 0;
  const [width, setWidth] = useState(1);
  const missing = src === null;
  return (
    <View style={[styles.player, { borderColor: active ? color : colors.line }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable
          onPress={() => { tap(); onFocus?.(); playClip(id, src ?? null, 0, null); }}
          disabled={missing || src === undefined}
          accessibilityRole="button"
          accessibilityLabel={`${title}: ${playing ? tr('Pause') : tr('Play')}`}
          style={[styles.playBig, { backgroundColor: missing ? colors.inkFaint : color }]}
        >
          <Ionicons name={mine && p.loading ? 'hourglass' : playing ? 'pause' : 'play'} size={24} color={colors.white} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <T w="bold" size={15} color={color}>{title}</T>
          {subtitle ? <T size={12} color={colors.inkSoft}>{subtitle}</T> : null}
        </View>
        <Pressable
          onPress={() => { tap(); onFocus?.(); seekClip(id, src ?? null, 0); playClip(id, src ?? null, 0, null); }}
          disabled={missing || src === undefined}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`${title}: ${tr('Play from the start')}`}
        >
          <Ionicons name="refresh" size={20} color={colors.inkSoft} />
        </Pressable>
      </View>
      {missing ? (
        <T size={12} color={colors.inkFaint} style={{ marginTop: 8 }}>{t('This recording is not on this device.')}</T>
      ) : (
        <>
          <Pressable
            onLayout={(e) => setWidth(e.nativeEvent.layout.width || 1)}
            onPress={(e) => total && seekClip(id, src ?? null, Math.max(0, Math.min(total, (e.nativeEvent.locationX / width) * total)))}
            accessibilityRole="adjustable"
            accessibilityLabel={tr('Position in the recording')}
            style={styles.track}
          >
            <View style={[styles.trackFill, { width: `${total ? Math.min(100, (pos / total) * 100) : 0}%`, backgroundColor: color }]} />
          </Pressable>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T size={11} color={colors.inkFaint}>{ltr(fmtTime(Math.round(pos)))}</T>
            <T size={11} color={colors.inkFaint}>{total ? ltr(fmtTime(Math.round(total))) : ''}</T>
          </View>
        </>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Hints                                                                */
/* ------------------------------------------------------------------ */

/**
 * Smart hints: offered, never pushed. Each tap shows one more level. Hints never change progress.
 * 1 explains without the answer, 2 shows the corrected sentence, 3 plays the learner's own earlier practice.
 */
export function HintBox({ item, onDone }: { item: MasteryItem; onDone?: () => void }) {
  const { t } = useT();
  // -1 closed, 0 open, then one level per tap.
  const [level, setLevel] = useState(-1);
  const clue = clueFor(item);
  if (level < 0) {
    return (
      <Pressable onPress={() => { tap(); setLevel(0); }} accessibilityRole="button" style={styles.hintAsk}>
        <Ionicons name="bulb-outline" size={16} color={colors.violet2} />
        <T w="semibold" size={13} color={colors.violet2}>{t('Need a hint?')}</T>
      </Pressable>
    );
  }
  const next = level === 0 ? t('Show me a clue') : level === 1 ? t('Show the correct sentence') : level === 2 ? t('Listen to my previous practice') : null;
  return (
    <View style={styles.hint} accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="bulb" size={16} color={colors.violet2} />
        <T w="bold" size={13} color={colors.violet2}>{t('Hint')}</T>
      </View>

      {level >= 1 ? (
        <View style={{ marginTop: 6 }}>
          <T size={14}>
            {clue.changes === 1 ? t('Look again at "{words}". One word needs to change.', { words: clue.wrong }) : t('Look again at "{words}". {n} words need to change.', { words: clue.wrong, n: clue.changes })}
          </T>
          {clue.note ? <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>{clue.note}</T> : null}
        </View>
      ) : null}

      {level >= 2 ? (
        <View style={{ marginTop: 10 }}>
          <T w="semibold" size={12} color={colors.inkSoft}>{t('THE CORRECT SENTENCE')}</T>
          <Marked pieces={markFix(item)} toneOf={() => 'fix'} size={15} />
        </View>
      ) : null}

      {level >= 3 ? (
        <View style={{ marginTop: 10 }}>
          {item.practice?.audio ? (
            <ClipButton id={`hint-${item.id}`} audio={item.practice.audio} label={t('Your earlier practice')} color={colors.good} />
          ) : (
            <T size={13} color={colors.inkSoft}>{t('You have no successful practice recording for this one yet. Read the correct sentence above out loud once, then try again.')}</T>
          )}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {next ? <HintChip label={next} onPress={() => setLevel(level + 1)} /> : null}
        <HintChip label={t('Got it! Let me try again.')} onPress={() => { setLevel(-1); onDone?.(); }} strong />
      </View>
    </View>
  );
}

function HintChip({ label, onPress, strong }: { label: string; onPress: () => void; strong?: boolean }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" style={[styles.hintChip, strong ? { backgroundColor: colors.violet2, borderColor: colors.violet2 } : null]}>
      <T w="semibold" size={13} color={strong ? colors.white : colors.violet2}>{label}</T>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Small things                                                         */
/* ------------------------------------------------------------------ */

/** A dot that pulses while the mic is on. */
export function LiveDot({ on }: { on: boolean }) {
  const [a] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!on) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 0.3, duration: 600, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(a, { toValue: 1, duration: 600, useNativeDriver: Platform.OS !== 'web' }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [on, a]);
  return <Animated.View style={[styles.dot, { opacity: on ? a : 0.4, backgroundColor: on ? colors.grammar : colors.inkFaint }]} />;
}

/** Grows in once when it appears, for phrases that just turned green. */
export function Pop({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const [a] = useState(() => new Animated.Value(0.85));
  useEffect(() => {
    Animated.spring(a, { toValue: 1, friction: 4, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [a]);
  return <Animated.View style={[style, { transform: [{ scale: a }] }]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  current: { backgroundColor: 'rgba(106,125,235,0.13)' },
  clip: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderRadius: radius.md, paddingVertical: 8, paddingHorizontal: 10, backgroundColor: colors.card, overflow: 'hidden', minHeight: 48 },
  clipIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  clipProg: { position: 'absolute', left: 0, bottom: 0, height: 3 },
  player: { borderWidth: 2, borderRadius: radius.lg, padding: 14, backgroundColor: colors.card, gap: 10 },
  playBig: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  track: { height: 22, justifyContent: 'center', borderRadius: 11, backgroundColor: colors.cardMuted, overflow: 'hidden' },
  trackFill: { position: 'absolute', left: 0, top: 0, bottom: 0, opacity: 0.85 },
  hintAsk: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.violetSoft, minHeight: 40 },
  hint: { backgroundColor: colors.violetSoft, borderRadius: radius.md, padding: 14, borderWidth: 1, borderColor: colors.violetLine },
  hintChip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1.5, borderColor: colors.violetLine, backgroundColor: colors.card, minHeight: 40, justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
