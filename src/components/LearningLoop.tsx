// Learning Loop card on the results screen: the one fix to practice, and after a second attempt,
// what each transcript shows. Text in the practiced language uses `content` so Arabic reads right to left.
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, Card, SectionTitle, T, tap } from './ui';
import { ListenButton } from './Voice';
import { compareAttempts, pickTopFix, type Comparison, type FillerSide } from '@/lib/learningLoop';
import { colors, radius } from '@/lib/theme';
import { startBorder, tr } from '@/lib/i18n';
import type { Target } from '@/lib/target';
import type { RetryFocus, Session } from '@/lib/types';

/** The fix a second attempt works on: the saved one, otherwise a new pick. */
export function retryFocusFor(s: Session | undefined): RetryFocus | null {
  if (!s || s.source !== 'voice') return null;
  return s.retry?.focus ?? pickTopFix(s);
}

const KIND_LABEL = { grammar: 'Grammar', vocabulary: 'Vocabulary', filler: 'Filler words' } as const;
const KIND_COLOR = { grammar: colors.grammar, vocabulary: colors.vocab, filler: colors.filler } as const;

/** What to work on: the original phrase and the correction, or the filler and how often it came up. */
export function FocusSummary({ focus, s, canSpeak, target }: { focus: RetryFocus; s: Session; canSpeak?: boolean; target: Target }) {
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
          {focus.issue ? <T w="semibold" size={15} color={color} style={{ marginTop: 10 }}>{focus.issue}</T> : null}
          <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>{tr('YOU SAID')}</T>
          <T size={15} color={colors.inkSoft} style={styles.strike} content>{focus.before}</T>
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
        <T w="semibold" size={15} color={head.color} style={{ flex: 1 }}>{tr(head.title, c.kind === 'filler' ? { word: c.word } : undefined)}</T>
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
  fix: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 4, backgroundColor: colors.goodSoft, borderRadius: 10, padding: 8 },
  compare: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  row: { backgroundColor: colors.cardMuted, borderRadius: radius.md, padding: 10 },
});
