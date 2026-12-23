// Learning Loop card on the results screen: the one fix to practice, and after a second attempt,
// what each transcript shows. Text in the practiced language uses `content` so Arabic reads right to left.
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, Card, SectionTitle, T, tap } from './ui';
import { ListenButton } from './Voice';
import { compareAttempts, pickTopFix, type Comparison, type FillerSide } from '@/lib/learningLoop';
import { pauseClip, playClip, resumeClip, stopClip, useClip } from '@/lib/clips';
import { audioExists } from '@/lib/audioStore';
import { clipFor } from '@/lib/skillText';
import { listenSpan } from '@/lib/words';
import { colors, radius } from '@/lib/theme';
import { startBorder, tr } from '@/lib/i18n';
import type { Target } from '@/lib/target';
import type { RetryFocus, Session } from '@/lib/types';

/** The fix a second attempt works on: the saved one, otherwise a new pick. */
export function retryFocusFor(s: Session | undefined): RetryFocus | null {
  if (!s || s.source !== 'voice') return null;
  return s.retry?.focus ?? pickTopFix(s);
}

const KIND_LABEL = { vocabulary: 'Vocabulary', filler: 'Filler words' } as const;
const KIND_COLOR = { vocabulary: colors.vocab, filler: colors.filler } as const;

/** What to work on: the original phrase and the correction, or the filler and how often it came up. */
export function FocusSummary({ focus, s, canSpeak, target, listen, locked }: {
  focus: RetryFocus;
  s: Session;
  canSpeak?: boolean;
  target: Target;
  /** Offer the learner's own recording of the original phrase (Practice this fix). */
  listen?: boolean;
  /** The microphone is in use, so nothing may play. */
  locked?: boolean;
}) {
  const color = KIND_COLOR[focus.kind];
  return (
    <View>
      <View style={[styles.tag, { backgroundColor: color + '1A' }]}>
        <T w="semibold" size={12} color={color}>{tr(KIND_LABEL[focus.kind])}</T>
      </View>
      {focus.kind === 'filler' ? (
        <>
          <T w="semibold" size={16} style={{ marginTop: 10 }}>
            {tr('You said "{word}" {n} times', { word: focus.word, n: s.analysis.fillers.find((f) => f.word === focus.word)?.count ?? 0 })}
          </T>
          <T size={14} color={colors.inkSoft} style={{ marginTop: 6 }}>{tr('Talk about the same idea again and pause instead of saying "{word}".', { word: focus.word })}</T>
        </>
      ) : (
        <>
          <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>{tr('YOU SAID')}</T>
          {listen ? <SaidWithAudio s={s} before={focus.before} locked={locked} /> : <T size={15} color={colors.inkSoft} style={styles.strike} content>{focus.before}</T>}
          <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 8 }}>{tr('TRY SAYING')}</T>
          <View style={styles.fix}>
            <Ionicons name="checkmark" size={16} color={colors.good} />
            <T w="semibold" size={15} style={{ flex: 1 }} content>{focus.after}</T>
            {canSpeak ? <ListenButton id={`loop-${s.id}`} text={focus.after} target={target} label={tr('Hear the fix')} compact /> : null}
          </View>
          {focus.explanation ? <T size={13} color={colors.inkFaint} style={{ marginTop: 6 }}>{focus.explanation}</T> : null}
        </>
      )}
    </View>
  );
}

/**
 * The original phrase with a control that plays it from the learner's own first recording: the
 * exact words when the recording has word times, otherwise the sentence they were in, otherwise
 * the whole recording. It is never a computer voice; with no recording it says so and offers nothing to play.
 */
function SaidWithAudio({ s, before, locked }: { s: Session; before: string; locked?: boolean }) {
  const { playing, loading, paused, finished } = useClip();
  // null until the device has been asked whether the recording is still there.
  const [found, setFound] = useState<boolean | null>(null);
  const clip = useMemo(() => clipFor(s, s.words?.length ? listenSpan(s.words, before) : null, before), [s, before]);
  const id = `said-${s.id}`;
  // Leaving the screen ends the playback.
  useEffect(() => () => stopClip(), []);
  // A recording that was deleted gets the plain message at once, never a play button that does nothing.
  const audio = clip?.audio;
  useEffect(() => {
    let live = true;
    if (audio) audioExists(audio).then((ok) => { if (live) setFound(ok); });
    return () => { live = false; };
  }, [audio]);
  // The microphone is about to be used or is in use: nothing may keep playing.
  useEffect(() => {
    if (locked) stopClip();
  }, [locked]);

  const on = playing === id;
  const busy = loading === id;
  const held = paused === id;
  const done = finished === id;
  const play = async () => {
    if (!clip) return;
    const ok = await playClip(id, clip.audio, clip.start, clip.end, { restart: true, exact: clip.exact === 'words' });
    if (!ok) setFound(false);
  };
  const press = () => {
    if (locked) return;
    tap();
    if (on) pauseClip();
    else if (held) resumeClip();
    else if (busy) stopClip();
    else play();
  };
  const label = on ? tr('Pause') : held ? tr('Resume') : done ? tr('Listen again') : clip?.exact === 'full' ? tr('Hear the full recording') : tr('Listen to what you said');
  const icon = on ? 'pause' : done ? 'refresh' : 'play';
  const tint = on ? colors.white : colors.grammar;

  return (
    <>
      <View style={[styles.said, on || held ? styles.saidOn : null]}>
        {on ? <Ionicons name="volume-high" size={16} color={colors.grammar} /> : null}
        <T size={15} color={on || held ? colors.ink : colors.inkSoft} style={[styles.strike, { flex: 1 }]} content>{before}</T>
      </View>
      {clip && found === null ? (
        <View style={styles.listenRow}><View style={{ minHeight: 40 }} /></View>
      ) : clip && found ? (
        <View style={styles.listenRow}>
          <Pressable
            onPress={press}
            disabled={locked}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: !!locked, busy }}
            style={({ pressed }) => [styles.listen, { backgroundColor: on ? colors.grammar : colors.grammarSoft, opacity: locked ? 0.45 : pressed ? 0.85 : 1 }]}
          >
            {busy ? <ActivityIndicator size="small" color={tint} /> : <Ionicons name={icon} size={16} color={tint} />}
            <T w="semibold" size={13} color={tint} style={{ flexShrink: 1 }}>{label}</T>
          </Pressable>
          {on || held ? (
            <Pressable
              onPress={() => { if (!locked) { tap(); play(); } }}
              disabled={locked}
              accessibilityRole="button"
              accessibilityLabel={tr('Play from the start')}
              hitSlop={6}
              style={({ pressed }) => [styles.again, { opacity: locked ? 0.45 : pressed ? 0.7 : 1 }]}
            >
              <Ionicons name="refresh" size={18} color={colors.grammar} />
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.noAudio}>
          <Ionicons name="volume-mute-outline" size={16} color={colors.inkFaint} />
          <T size={12} color={colors.inkFaint} style={{ flex: 1 }}>{tr('Original audio is unavailable for this recording.')}</T>
        </View>
      )}
    </>
  );
}

export function LearningLoopCard({ s, canSpeak, target }: { s: Session; canSpeak: boolean; target: Target }) {
  const router = useRouter();
  const focus = retryFocusFor(s);
  if (!focus) return null;
  const open = () => {
    tap();
    router.push({ pathname: '/retry/[id]', params: { id: s.id } });
  };
  const result = compareAttempts(s);

  return (
    <>
      <SectionTitle>{tr('Your top fix to practice')}</SectionTitle>
      <Card style={startBorder(4, colors.brand)}>
        <FocusSummary focus={focus} s={s} canSpeak={canSpeak} target={target} />
        {result ? (
          <CompareView c={result} />
        ) : (
          <T size={14} color={colors.inkSoft} style={{ marginTop: 12 }}>
            {tr(focus.kind === 'filler' ? 'Record a short second try. Lango will count "{word}" again and compare.' : 'Record a short second try using the correction. Lango will compare it with your first attempt.', { word: focus.kind === 'filler' ? focus.word : '' })}
          </T>
        )}
        <Button label={tr(result ? 'Try it again' : 'Practice this fix')} icon="mic" variant={result ? 'secondary' : 'primary'} onPress={open} style={{ marginTop: 14 }} />
      </Card>
    </>
  );
}

const FIX_TEXT = {
  used: { icon: 'checkmark-circle', color: colors.good, title: 'You used the correction', body: 'You said the corrected version and did not repeat the original phrase.' },
  mixed: { icon: 'git-compare', color: colors.filler, title: 'You used the correction, and the old phrase too', body: 'The corrected version is there, but the original phrase came back as well.' },
  'not-yet': { icon: 'refresh-circle', color: colors.grammar, title: 'Not yet: the original phrase came back', body: 'You repeated the original phrase without the correction. Try once more.' },
  'not-observed': { icon: 'help-circle', color: colors.inkSoft, title: 'The original mistake did not come up', body: 'Neither the original phrase nor the correction is in your second attempt, so there is nothing to compare yet.' },
} as const;

const FILLER_TEXT = {
  none: { icon: 'checkmark-circle', color: colors.good, title: '"{word}" did not come up this time' },
  fewer: { icon: 'trending-down', color: colors.good, title: 'Fewer "{word}" for the words you said' },
  same: { icon: 'remove-circle', color: colors.inkSoft, title: 'The same rate of "{word}"' },
  more: { icon: 'trending-up', color: colors.grammar, title: 'More "{word}" for the words you said' },
} as const;

/** Plain counts from the transcripts, never a score or percentage. */
function sideText(x: FillerSide, first: boolean) {
  const vars = { count: x.count, words: x.words };
  if (first) return tr(x.count === 1 ? 'Before: 1 time in {words} words.' : 'Before: {count} times in {words} words.', vars);
  return tr(x.count === 1 ? 'This try: 1 time in {words} words.' : 'This try: {count} times in {words} words.', vars);
}

function CompareView({ c }: { c: Comparison }) {
  const head = c.kind === 'filler' ? FILLER_TEXT[c.outcome] : FIX_TEXT[c.outcome];
  return (
    <View style={styles.compare}>
      <T w="bold" size={13} color={colors.brand}>{tr('YOUR SECOND ATTEMPT')}</T>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 8 }}>
        <Ionicons name={head.icon} size={22} color={head.color} />
        <T w="semibold" size={15} color={head.color === colors.filler ? colors.ink : head.color} style={{ flex: 1 }}>{tr(head.title, c.kind === 'filler' ? { word: c.word } : undefined)}</T>
      </View>
      {c.kind === 'filler' ? (
        <View style={{ marginTop: 10, gap: 8 }}>
          <Row text={sideText(c.first, true)} />
          <Row text={sideText(c.second, false)} />
        </View>
      ) : (
        <>
          <T size={13} color={colors.inkSoft} style={{ marginTop: 4 }}>{tr(FIX_TEXT[c.outcome].body)}</T>
          <View style={{ marginTop: 10, gap: 8 }}>
            {c.firstLine ? <Row label={tr('First attempt')} text={c.firstLine} content /> : null}
            {c.fixLine ? <Row label={tr('Second attempt')} text={c.fixLine} content good /> : null}
            {c.oldLine && c.oldLine !== c.fixLine ? <Row label={tr(c.fixLine ? 'Second attempt, also' : 'Second attempt')} text={c.oldLine} content /> : null}
          </View>
        </>
      )}
      <T size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>{tr('Based only on what your two transcripts contain.')}</T>
    </View>
  );
}

function Row({ label, text, content, good }: { label?: string; text: string; content?: boolean; good?: boolean }) {
  return (
    <View style={[styles.row, good ? { backgroundColor: colors.goodSoft } : null]}>
      {label ? <T w="semibold" size={12} color={colors.inkFaint}>{label}</T> : null}
      <T size={14} style={label ? { marginTop: 2 } : null} content={content}>{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  strike: { textDecorationLine: 'line-through' },
  said: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10 },
  saidOn: { backgroundColor: colors.grammarSoft, paddingVertical: 6, paddingHorizontal: 8, marginTop: 2 },
  listenRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  listen: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 999, minHeight: 40, flexShrink: 1 },
  again: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.grammarSoft },
  noAudio: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  fix: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 4, backgroundColor: colors.goodSoft, borderRadius: 10, padding: 8 },
  compare: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  row: { backgroundColor: colors.cardMuted, borderRadius: radius.md, padding: 10 },
});
