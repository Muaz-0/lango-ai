// One grammar correction with the learner's own voice: hear the exact moment of the mistake,
// record the right version, get it checked, compare before and after, and get hints when stuck.
import { useState } from 'react';
import { ActivityIndicator, Animated, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Card, T, fmtTime, tap } from './ui';
import { AudioButton } from './AudioButton';
import { HelpIcons, SentenceHelp, type HelpKind } from './SentenceHelp';
import { FriendlyError, transcribe } from '@/lib/api';
import { keepRecording, dropRecording } from '@/lib/audioStore';
import { ensureAiConsent } from '@/lib/consent';
import { clue, fixesOf, newMastery, ownEarlierRecording } from '@/lib/mastery';
import { keyOf } from '@/lib/skills';
import { useStore } from '@/lib/store';
import { asTarget } from '@/lib/target';
import { colors, radius, shadow } from '@/lib/theme';
import { grow } from '@/lib/recorderMeter';
import { useTake } from '@/lib/useTake';
import { checkFix, listenSpan } from '@/lib/words';
import { getNative, tr } from '@/lib/i18n';
import type { Session } from '@/lib/types';

const MAX_SEC = 20;
/** A unique file name part for each attempt. */
const clock = () => Date.now();
const stamp = () => clock().toString(36);

/**
 * mode "report": the fix is shown (the analysis page).
 * mode "practice": the fix stays hidden until the learner says it or asks for it as a hint.
 */
export function CorrectionCard({ session, index, mode, coachVoice, onPass }: { session: Session; index: number; mode: 'report' | 'practice'; coachVoice?: React.ReactNode; onPass?: () => void }) {
  const { mastery, saveMastery, profile, patchProfile, recordSkill } = useStore();
  const record = mastery.find((m) => m.sessionId === session.id);
  const base = record?.items[index] ?? newMastery(session).items[index];
  const target = asTarget(session.target);
  const take = useTake(MAX_SEC, () => ensureAiConsent(profile, patchProfile));
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{ passed: boolean; heard: string; repeated: boolean } | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [help, setHelp] = useState<HelpKind | null>(null);
  // Help asked for on a sample (which is never saved) is kept for as long as the card is open.
  const [extra, setExtra] = useState<{ why?: typeof base.why; tr?: typeof base.tr }>({});
  if (!base) return null;
  const item = { ...base, ...extra };
  // The coach's own record of this fix: its kind, so the same habit is recognised in later sessions.
  const g = fixesOf(session)[index];
  const key = `${session.id}-${index}`;
  const showFix = mode === 'report' || item.verified || item.hints >= 2;
  const earlier = ownEarlierRecording(mastery, item.fix, { sessionId: session.id, index });
  // A sample is someone else's example, never the learner's own recording.
  const sample = session.source === 'sample';
  const noAudioNote = sample
    ? tr('This is a sample, so there is no recording of it.')
    : session.source === 'text'
    ? tr('You typed this one, so there is no recording of it.')
    : !session.audio
      ? tr('This session was recorded before Lango kept recordings.')
      : tr('We could not find this moment in your recording.');

  // Where they said it the old way, to the word when the word times are known.
  const mine = session.audio && !sample ? (session.words ? listenSpan(session.words, item.quote) ?? item.span : item.span) : null;

  const update = (fn: (it: typeof item) => typeof item) =>
    saveMastery(session.id, (m) => {
      const cur = m ?? newMastery(session);
      const items = cur.items.map((it, i) => (i === index ? fn(it) : it));
      return { ...cur, items };
    });

  async function toggleRecord() {
    if (checking) return;
    if (take.recording) {
      take.stop();
      return;
    }
    setResult(null);
    const ended = take.next();
    if (!(await take.start())) return;
    tap('medium');
    // However the take ends (the stop button, the time limit, leaving the app), what was said is checked.
    const t = await ended;
    if (t) check(t.uri);
  }

  async function check(uri: string) {
    setChecking(true);
    try {
      // Keep this attempt so the learner can hear it, whether it passed or not.
      const ref = await keepRecording(uri, `fix-${session.id}-${index}-${stamp()}`);
      const res = await transcribe(uri, target, true);
      const heard = res.text.trim();
      if (!heard) {
        take.setError(tr('We could not hear enough speech. Try again a little closer to the mic.'));
        dropRecording(ref);
        return;
      }
      const c = checkFix(item.quote, item.fix, heard);
      setResult({ passed: c.passed, heard, repeated: c.repeatedMistake });
      update((it) => {
        // The newest successful recording replaces the older one; a failed try never does.
        if (it.lastTry && it.lastTry !== it.audio) dropRecording(it.lastTry);
        if (c.passed && it.audio && it.audio !== ref) dropRecording(it.audio);
        return {
          ...it,
          attempts: it.attempts + 1,
          misses: c.passed ? 0 : it.misses + 1,
          verified: it.verified || c.passed,
          verifiedAt: c.passed && !it.verified ? Date.now() : it.verifiedAt,
          audio: c.passed ? ref : it.audio,
          audioVerified: c.passed ? !!ref : it.audioVerified,
          lastTry: ref,
          lastHeard: heard,
          lastPassed: c.passed,
        };
      });
      // Saying the fix right counts for its learning target too (as a repeated sentence, not a new one).
      const skill = keyOf(target, { quote: item.quote, fix: item.fix, category: g?.category, rule: g?.rule });
      if (skill) recordSkill(skill.id, { id: `fix-${session.id}-${index}-${stamp()}`, at: clock(), via: 'repeat', ok: c.passed, answer: heard, audio: c.passed ? ref : null });
      if (c.passed) {
        // The screen's own celebration when it has one, else the small one on this card.
        if (onPass) onPass();
        else tap('success');
        setCelebrate(true);
        setTimeout(() => setCelebrate(false), 1800);
      }
    } catch (e) {
      take.setError(e instanceof FriendlyError ? e.message : tr('Something went wrong. Please try again.'));
    } finally {
      setChecking(false);
    }
  }

  const hint = clue(item);
  const statusColor = item.verified ? colors.good : colors.grammar;

  return (
    <Card style={[styles.card, { borderColor: item.verified ? colors.good : colors.line }]}>
      <View style={styles.top}>
        <View style={[styles.dot, { backgroundColor: statusColor }]}>
          <Ionicons name={item.verified ? 'checkmark' : 'close'} size={14} color={colors.white} />
        </View>
        <T w="semibold" size={15} color={item.verified ? colors.good : colors.grammar} style={{ flex: 1 }}>{item.issue || tr('Grammar')}</T>
        {item.span ? <T size={12} color={colors.inkFaint}>{fmtTime(item.span.start)}</T> : null}
        <HelpIcons open={help} onToggle={(k) => setHelp((h) => (h === k ? null : k))} canTranslate={getNative() !== target} />
      </View>

      <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>{tr('YOU SAID')}</T>
      {/* The red speaker plays the learner's own voice, saying it the old way. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T size={15} color={colors.grammar} style={[styles.wrong, { flex: 1 }]} content>{item.quote}</T>
        <AudioButton compact id={`before-${key}`} audio={mine ? session.audio : null} start={mine?.start} end={mine?.end} label={tr('Hear your mistake')} tone="bad" />
      </View>
      {!sample && !mine ? <T size={11} color={colors.inkFaint}>{noAudioNote}</T> : null}

      {showFix ? (
        <>
          <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 10 }}>{tr('SAY IT LIKE THIS')}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T w="semibold" size={15} color={colors.good} style={{ flex: 1 }} content>{item.fix}</T>
            {coachVoice}
          </View>
        </>
      ) : null}
      {mode === 'report' && item.explanation ? <T size={13} color={colors.inkFaint} style={{ marginTop: 6 }}>{item.explanation}</T> : null}
      <SentenceHelp
        key={help || 'none'}
        open={help}
        onClose={() => setHelp(null)}
        target={target}
        quote={item.quote}
        fix={item.fix}
        showFix={showFix}
        explanation={item.explanation}
        explainedIn={session.explainedIn}
        category={g?.category}
        why={item.why}
        tr={item.tr}
        onSave={(patch) => {
          setExtra((x) => ({ ...x, ...patch }));
          if (session.source !== 'sample') update((it) => ({ ...it, ...patch }));
        }}
      />

      {/* After: the learner's own voice saying it right. Samples have no voice of the learner's to play. */}
      {sample ? null : (
      <View style={styles.pair}>
        <View style={styles.side}>
          <T w="semibold" size={11} color={colors.good}>{tr('AFTER')}</T>
          <AudioButton
            id={`after-${key}`}
            audio={item.audioVerified ? item.audio : null}
            label={tr('Hear your correct version')}
            tone="good"
            missing={tr('Record the right version to hear it here.')}
          />
        </View>
      </View>
      )}

      {/* Record the correct version. */}
      <View style={styles.recordRow}>
        <Pressable
          onPress={toggleRecord}
          disabled={checking || take.starting || take.stopping}
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }], opacity: checking ? 0.6 : 1 })}
          accessibilityRole="button"
          accessibilityLabel={take.recording ? tr('Stop and check') : tr('Record the right version')}
        >
          <View>
            <Animated.View style={[styles.halo, { opacity: take.recording ? 1 : 0, transform: [{ scale: grow(take.level, 0.4) }] }]} />
            <LinearGradient colors={take.recording || take.stopping ? [colors.ink, '#3A3F5C'] : ['#F4477A', colors.brand]} style={styles.mic}>
              {checking || take.starting || take.stopping ? <ActivityIndicator color={colors.white} /> : <Ionicons name={take.recording ? 'stop' : 'mic'} size={24} color={colors.white} />}
            </LinearGradient>
          </View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <T w="semibold" size={14}>
            {checking ? tr('Checking...') : take.stopping ? tr('Saving…') : take.starting ? tr('Starting…') : take.recording ? tr('Listening... tap to check') : item.verified ? tr('Say it again any time') : tr('Record the right version')}
          </T>
          <T size={12} color={colors.inkSoft}>
            {take.recording ? `${fmtTime(take.seconds)} / ${fmtTime(MAX_SEC)}` : showFix ? tr('Say the green version out loud.') : tr('Say the sentence the right way, from memory.')}
          </T>
        </View>
      </View>
      {take.denied && Platform.OS !== 'web' ? (
        <Pressable onPress={() => Linking.openSettings()} style={{ marginTop: 6 }} accessibilityRole="button">
          <T w="semibold" size={13} color={colors.brand}>{tr('Open settings')}</T>
        </Pressable>
      ) : null}
      {take.error ? <T size={13} color={colors.grammar} style={{ marginTop: 8 }}>{take.error}</T> : null}

      {result || item.lastHeard ? (
        <View style={[styles.result, { backgroundColor: (result?.passed ?? item.lastPassed) ? colors.goodSoft : colors.grammarSoft }]}>
          <Ionicons name={(result?.passed ?? item.lastPassed) ? 'checkmark-circle' : 'refresh-circle'} size={20} color={(result?.passed ?? item.lastPassed) ? colors.good : colors.grammar} />
          <View style={{ flex: 1 }}>
            <T w="semibold" size={14} color={(result?.passed ?? item.lastPassed) ? colors.good : colors.grammar}>
              {(result?.passed ?? item.lastPassed) ? tr('You said it right!') : result?.repeated ? tr('That still sounds like the old version.') : tr('Not quite yet. Try once more.')}
            </T>
            <T size={13} color={colors.inkSoft} content>{tr('We heard: "{text}"', { text: result?.heard ?? item.lastHeard ?? '' })}</T>
          </View>
        </View>
      ) : null}
      {/* A passing try is already the AFTER recording above. */}
      {item.lastTry && item.lastTry !== item.audio ? (
        <AudioButton id={`try-${key}`} audio={item.lastTry} label={tr('Hear your last try')} style={{ marginTop: 8 }} />
      ) : null}

      {celebrate ? (
        <View style={styles.celebrate} pointerEvents="none">
          <Ionicons name="sparkles" size={18} color={colors.gold} />
          <T w="bold" size={14} color={colors.good}>{tr('Fixed!')}</T>
        </View>
      ) : null}

      {/* Hints after two misses. They help, but only speech counts as fixing it. */}
      {mode === 'practice' && !item.verified && item.misses >= 2 ? (
        <View style={styles.hints}>
          {item.hints === 0 ? (
            <Pressable onPress={() => { tap(); update((it) => ({ ...it, hints: 1 })); }} style={styles.hintBtn} accessibilityRole="button">
              <Ionicons name="bulb-outline" size={16} color={colors.gold} />
              <T w="semibold" size={13} color={colors.ink}>{tr('Need a hint?')}</T>
            </Pressable>
          ) : (
            <View style={{ gap: 8 }}>
              <T size={13} color={colors.inkSoft}>
                {tr('Hint: {issue}. The right version has {n} words, and the changed word starts with "{letter}".', { issue: item.issue || tr('Grammar'), n: hint.words, letter: hint.first })}
              </T>
              {item.hints === 1 ? (
                <Pressable onPress={() => { tap(); update((it) => ({ ...it, hints: 2 })); }} style={styles.hintBtn} accessibilityRole="button">
                  <Ionicons name="eye-outline" size={16} color={colors.gold} />
                  <T w="semibold" size={13} color={colors.ink}>{tr('Show me the answer')}</T>
                </Pressable>
              ) : null}
              {earlier ? <AudioButton id={`earlier-${key}`} audio={earlier} label={tr('Hear yourself say it right before')} tone="good" /> : null}
              <T size={12} color={colors.inkFaint}>{tr('Hints help you remember. Only saying it right turns it green.')}</T>
            </View>
          )}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 12, borderWidth: 1.5 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  wrong: { textDecorationLine: 'line-through', textDecorationColor: colors.grammar },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 14 },
  side: { flexGrow: 1, flexBasis: 200, gap: 6 },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  mic: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', ...shadow },
  halo: { position: 'absolute', top: -8, left: -8, width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandSoft },
  result: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 12, borderRadius: radius.md, padding: 12 },
  celebrate: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.goodSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  hints: { marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.goldSoft },
  hintBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
});
