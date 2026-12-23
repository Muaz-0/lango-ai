// What was said, first on the results screen, with every mistake coloured by its kind. A tap on a colour
// or on a count shows that one mistake: what was said, the better way, and both voices (the learner's own
// recording, and the AI voice reading the better way). Everything comes from this session; a mistake that
// cannot be placed in the text or the recording is not highlighted or played by guesswork.
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { AudioButton } from './AudioButton';
import { SpeedControl } from './SpeedControl';
import { ListenButton } from './Voice';
import { T, fmtTime, tap } from './ui';
import { fillerSpans, mistakeTotal } from '@/lib/analysis';
import { canMaster } from '@/lib/mastery';
import { around, listenSpan, markRuns, shorten, type MarkKind, type Run } from '@/lib/words';
import { dirIcon, isRTL, tr } from '@/lib/i18n';
import { arFonts, colors, fonts, radius, shadow } from '@/lib/theme';
import type { Target } from '@/lib/target';
import type { Session } from '@/lib/types';

type Kind = MarkKind | 'pronunciation';
type Look = { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; soft: string; mark: string; on: string };
export const MARK_LOOK: Record<Kind, Look> = {
  grammar: { label: 'Grammar', icon: 'construct', color: colors.grammar, soft: colors.grammarSoft, mark: '#FBD0D1', on: colors.white },
  filler: { label: 'Filler words', icon: 'chatbubble-ellipses', color: colors.filler, soft: colors.fillerSoft, mark: colors.fillerMark, on: colors.ink },
  vocabulary: { label: 'Word choice', icon: 'book', color: colors.vocab, soft: colors.vocabSoft, mark: '#CBE2FA', on: colors.white },
  pronunciation: { label: 'Pronunciation', icon: 'mic', color: colors.pron, soft: colors.pronSoft, mark: colors.pronSoft, on: colors.white },
};

/** The text with its coloured pieces. With `onPick`, each coloured piece can be tapped. */
export function MarkedText({ runs, target, picked, onPick }: {
  runs: Run[];
  target: Target;
  picked?: { kind: Kind; ref: number } | null;
  onPick?: (kind: MarkKind, ref: number) => void;
}) {
  const arabic = target === 'ar';
  const base = arabic
    ? { fontFamily: arFonts.regular, fontSize: 17, lineHeight: 34, textAlign: 'right' as const, writingDirection: 'rtl' as const }
    : { fontFamily: fonts.regular, fontSize: 16, lineHeight: 29, ...(isRTL() ? { textAlign: 'left' as const, writingDirection: 'ltr' as const } : null) };
  return (
    <Text style={[{ color: colors.ink }, base]}>
      {runs.map((r, i) => {
        if (!r.kind) return <Text key={i}>{r.text}</Text>;
        const on = picked?.kind === r.kind && picked.ref === r.ref;
        return (
          <Text
            key={i}
            onPress={onPick ? () => onPick(r.kind!, r.ref) : undefined}
            accessibilityRole={onPick ? 'button' : undefined}
            style={{ backgroundColor: MARK_LOOK[r.kind].mark, fontFamily: arabic ? arFonts.semibold : fonts.semibold, textDecorationLine: on ? 'underline' : 'none' }}
          >
            {r.text}
          </Text>
        );
      })}
    </Text>
  );
}

/** Longer than this, the transcript opens on a tap: the counts stay in reach. */
const SHORT = 520;

export function MarkedTranscript({ s, target, canSpeak }: { s: Session; target: Target; canSpeak: boolean }) {
  const router = useRouter();
  const a = s.analysis;
  const runs = useMemo(() => markRuns(s.transcript, a.grammar, a.vocabulary, fillerSpans(s.transcript, target)), [s.transcript, a, target]);
  const totals = mistakeTotal(a);
  const spoken = s.source === 'voice' || s.source === 'talk';

  // How many places each kind has, so a tap on a count walks through them.
  const size: Record<Kind, number> = {
    grammar: a.grammar.length,
    vocabulary: a.vocabulary.length,
    pronunciation: a.pronunciation.length,
    filler: runs.reduce((n, r) => (r.kind === 'filler' ? Math.max(n, r.ref + 1) : n), 0),
  };
  const counts: { kind: Kind; n: number }[] = [
    { kind: 'grammar', n: totals.grammar },
    { kind: 'filler', n: totals.fillers },
    { kind: 'vocabulary', n: totals.vocabulary },
    // Only when the coach gave some: a transcript alone says little about pronunciation.
    ...(totals.pronunciation ? [{ kind: 'pronunciation' as const, n: totals.pronunciation }] : []),
  ];
  // The first thing to fix is open from the start, so the two voices are one tap away.
  const [picked, setPicked] = useState<{ kind: Kind; ref: number } | null>(() =>
    a.grammar.length ? { kind: 'grammar', ref: 0 } : a.vocabulary.length ? { kind: 'vocabulary', ref: 0 } : size.filler ? { kind: 'filler', ref: 0 } : null,
  );
  const [all, setAll] = useState(false);
  const long = s.transcript.length > SHORT;
  const pickedAt = picked ? runs.find((r) => r.kind === picked.kind && r.ref === picked.ref)?.start : undefined;
  const open = all || !long || (pickedAt != null && pickedAt >= SHORT);
  const shown = open ? runs : shorten(runs, SHORT);

  // Sessions that can be mastered go there; the others get the short drill.
  const sessionId = s.id;
  const mastery = canMaster(s);
  const practise = () => router.push(mastery ? { pathname: '/master/[id]', params: { id: sessionId } } : { pathname: '/drill', params: { session: sessionId } });

  const next = (kind: Kind) => {
    tap();
    if (!size[kind]) return;
    setPicked((p) => ({ kind, ref: p?.kind === kind ? (p.ref + 1) % size[kind] : 0 }));
  };

  return (
    <View style={styles.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={spoken ? 'mic' : 'document-text'} size={17} color={colors.brand} />
        <T w="bold" size={16} style={{ flex: 1 }} accessibilityRole="header">{tr(spoken ? 'You said' : s.source === 'sample' ? 'Sample' : 'You wrote')}</T>
      </View>
      <T size={12} color={colors.inkFaint} style={{ marginBottom: 8 }}>{tr('Tap a colour to fix it.')}</T>
      <MarkedText runs={shown} target={target} picked={picked} onPick={(kind, ref) => { tap(); setPicked({ kind, ref }); }} />
      {long ? (
        <Pressable onPress={() => { tap(); setAll((v) => !v); }} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'flex-start', paddingVertical: 6 }}>
          <T w="semibold" size={13} color={colors.brand}>{tr(open ? 'Show less' : 'Show all')}</T>
        </Pressable>
      ) : null}

      <View style={styles.counts}>
        {counts.map(({ kind, n }) => {
          const look = MARK_LOOK[kind];
          const on = picked?.kind === kind;
          return (
            <Pressable key={kind} onPress={() => next(kind)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${tr(look.label)}: ${n}`} style={styles.count}>
              <View style={[styles.ring, { borderColor: look.color, backgroundColor: on ? look.color : look.soft }]}>
                <Ionicons name={look.icon} size={15} color={on ? look.on : look.color} />
                <T w="extrabold" size={19} color={on ? look.on : colors.ink} style={{ lineHeight: 23 }}>{n}</T>
              </View>
              <T w="medium" size={11} color={colors.inkSoft} style={{ textAlign: 'center' }}>{tr(look.label)}</T>
            </Pressable>
          );
        })}
      </View>

      {picked ? <Detail key={`${picked.kind}-${picked.ref}`} s={s} target={target} canSpeak={canSpeak} runs={runs} picked={picked} onPractice={practise} /> : null}

      {s.audio ? (
        <View style={styles.whole}>
          <AudioButton id={`whole-${s.id}`} audio={s.audio} label={tr('Play the whole recording')} />
          <View style={{ marginTop: 12 }}><SpeedControl /></View>
          {s.segments.length > 1 ? <Sentences s={s} /> : null}
        </View>
      ) : null}
    </View>
  );
}

/** One mistake: what was said, the better way, why, and both voices. */
function Detail({ s, target, canSpeak, runs, picked, onPractice }: {
  s: Session;
  target: Target;
  canSpeak: boolean;
  runs: Run[];
  picked: { kind: Kind; ref: number };
  onPractice: () => void;
}) {
  const a = s.analysis;
  const look = MARK_LOOK[picked.kind];
  let said = '';
  let better = '';
  let why = '';
  let find = '';
  let span: { start: number; end: number } | null = null;
  if (picked.kind === 'grammar') {
    const g = a.grammar[picked.ref];
    if (!g) return null;
    said = g.quote; better = g.fix; why = g.tr?.text || g.explanation || g.issue; find = g.quote; span = g.span ?? null;
  } else if (picked.kind === 'vocabulary') {
    const v = a.vocabulary[picked.ref];
    if (!v) return null;
    said = v.quote; better = v.better; why = v.explanation; find = v.quote;
  } else if (picked.kind === 'pronunciation') {
    const p = a.pronunciation[picked.ref];
    if (!p) return null;
    said = p.word; why = p.tip; find = p.word;
  } else {
    const run = runs.find((r) => r.kind === 'filler' && r.ref === picked.ref);
    if (!run) return null;
    said = run.text.trim();
    const n = runs.filter((r) => r.kind === 'filler' && r.text.trim().toLowerCase() === said.toLowerCase()).length;
    why = `${tr('You said "{word}" {n} times', { word: said, n })}. ${tr('A short silent pause sounds more confident.')}`;
    find = around(s.transcript, run.start, run.text.length);
  }
  if (s.audio && s.words) span = listenSpan(s.words, find) ?? span;

  return (
    <View style={[styles.detail, { borderColor: look.color }]} accessibilityLiveRegion="polite">
      <View style={styles.pair}>
        <Ionicons name="close-circle" size={18} color={look.color} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="semibold" size={11} color={colors.inkFaint}>{tr('YOU SAID')}</T>
          <T w="medium" size={15} content>{said}</T>
        </View>
      </View>
      {better ? (
        <View style={[styles.pair, { marginTop: 8 }]}>
          <Ionicons name="checkmark-circle" size={18} color={colors.good} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="semibold" size={11} color={colors.good}>{tr('SAY IT LIKE THIS')}</T>
            <T w="bold" size={15} content>{better}</T>
          </View>
        </View>
      ) : null}
      {why ? <T size={13} color={colors.inkSoft} style={{ marginTop: 8 }}>{why}</T> : null}
      <View style={styles.voices}>
        {s.audio && span ? <AudioButton id={`mine-${s.id}-${picked.kind}-${picked.ref}`} audio={s.audio} start={span.start} end={span.end} label={tr('Hear yourself')} tone="bad" /> : null}
        {better && canSpeak ? <ListenButton id={`right-${s.id}-${picked.kind}-${picked.ref}`} text={better} target={target} label={tr('Hear the coach say it')} /> : null}
      </View>
      {picked.kind === 'grammar' && better ? (
        <Pressable onPress={() => { tap('medium'); onPractice(); }} accessibilityRole="button" style={({ pressed }) => [styles.practise, { opacity: pressed ? 0.9 : 1 }]}>
          <Ionicons name="mic" size={18} color={colors.white} />
          <T w="bold" size={15} color={colors.white}>{tr('Say it right')}</T>
          <Ionicons name={dirIcon('arrow-forward')} size={16} color={colors.white} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Each sentence with its own play button, from the transcription's sentence times. Opened on a tap. */
function Sentences({ s }: { s: Session }) {
  const [open, setOpen] = useState(false);
  const list = s.segments.filter((g) => g.text.trim() && g.end > g.start).slice(0, 60);
  if (!list.length) return null;
  return (
    <View style={{ marginTop: 12 }}>
      <Pressable onPress={() => { tap(); setOpen((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 }}>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.brand} />
        <T w="semibold" size={13} color={colors.brand}>{tr(open ? 'Hide sentences' : 'Listen sentence by sentence')}</T>
      </Pressable>
      {open ? list.map((g, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>
          <AudioButton id={`seg-${s.id}-${i}`} audio={s.audio} start={g.start} end={g.end} label={fmtTime(g.start)} />
          <T size={13} style={{ flex: 1 }} content>{g.text.trim()}</T>
        </View>
      )) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 14, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, ...shadow },
  counts: { flexDirection: 'row', justifyContent: 'space-between', gap: 6, marginTop: 14 },
  count: { flex: 1, alignItems: 'center', gap: 5 },
  ring: { width: 62, height: 62, borderRadius: 31, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  detail: { marginTop: 14, borderRadius: radius.md, borderWidth: 1.5, padding: 12 },
  pair: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  voices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' },
  practise: { marginTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 46, borderRadius: radius.md, backgroundColor: colors.brand },
  whole: { marginTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 12 },
});
