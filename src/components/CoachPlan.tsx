// "Today's plan": the practice planning agent (api/plan.js, running on Shelled AI) reads a short
// summary of the learner's own results, picks one focus, writes a speaking task for it and checks
// it. Nothing runs until the learner asks. The last plan is kept on the device.
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Button, Card, T } from './ui';
import { FriendlyError, planPractice, type PracticePlan } from '@/lib/api';
import { planInput } from '@/lib/planInput';
import { ensureAiConsent } from '@/lib/consent';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';

const KEY = 'lango:plan';

export function CoachPlan() {
  const { t } = useT();
  const router = useRouter();
  const { sessions, profile, patchProfile } = useStore();
  const { target } = usePracticeLanguage();
  const input = useMemo(() => planInput(sessions, target), [sessions, target]);
  const [plan, setPlan] = useState<PracticePlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(KEY).then((raw) => {
      if (!live || !raw) return;
      try { setPlan(JSON.parse(raw)); } catch {}
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  if (!input) return null;
  const shown = plan && plan.target === target ? plan : null;

  async function make() {
    if (!input) return;
    // The summary goes to Shelled AI (and the coach's usual models as a backup), so ask first like every other AI step.
    if (!(await ensureAiConsent(profile, patchProfile))) return;
    setBusy(true);
    setError('');
    try {
      const latest = sessions.find((s) => (s.target || 'en') === target && s.analysis?.level)?.analysis.level;
      const p = await planPractice({ target, level: profile?.levels?.[target] || latest || undefined, ...input });
      setPlan(p);
      AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});
    } catch (e) {
      setError(e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const onShelled = shown?.steps.every((s) => s.engine === 'shelled');
  return (
    <Card style={{ marginTop: 16 }}>
      <T w="bold" size={13} color={colors.brand}>{t("TODAY'S PLAN")}</T>
      {shown ? (
        <>
          <T w="bold" size={17} style={{ marginTop: 4 }} content>{shown.focus}</T>
          {shown.why ? <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }} content>{shown.why}</T> : null}
          <View style={styles.task}>
            <T w="medium" size={15} content>{shown.task}</T>
            {shown.meaning ? <T size={12} color={colors.inkSoft} style={{ marginTop: 4 }} content>{shown.meaning}</T> : null}
          </View>
          {shown.examples.length ? (
            <>
              <T w="semibold" size={12} color={colors.inkSoft} style={{ marginTop: 12 }}>{t('Say it like this')}</T>
              {shown.examples.map((e, i) => (
                <T key={i} size={14} style={{ marginTop: 4 }} content>{`${i + 1}. ${e}`}</T>
              ))}
            </>
          ) : null}
          <Button
            label={t('Practice this')}
            icon="mic"
            style={{ marginTop: 14 }}
            onPress={() => router.push({ pathname: '/practice', params: { idea: shown.task, ideaMeaning: shown.meaning || '', ideaTarget: shown.target } })}
          />
          <T size={11} color={colors.inkFaint} style={{ marginTop: 10 }}>
            {t(shown.revised ? 'Made in {n} steps: chose a focus, wrote a task, checked it, and fixed what the check found.' : 'Made in {n} steps: chose a focus, wrote a task, and checked it.', { n: shown.steps.length })}
            {' '}
            {t(onShelled ? 'Runs on Shelled AI.' : 'Shelled AI was busy, so the usual coach models made this one.')}
          </T>
          <Button label={t('New plan')} variant="ghost" loading={busy} onPress={make} style={{ marginTop: 4 }} />
        </>
      ) : (
        <>
          <T size={14} color={colors.inkSoft} style={{ marginTop: 4 }}>
            {t('Your coach agent reads your recent results, picks one thing to work on, writes a task for it, and checks it.')}
          </T>
          <Button label={t("Make today's plan")} icon="list" loading={busy} onPress={make} style={{ marginTop: 12 }} />
          {busy ? <T size={12} color={colors.inkFaint} style={{ marginTop: 8, textAlign: 'center' }}>{t('This takes about 20 seconds.')}</T> : null}
        </>
      )}
      {error ? <T size={13} color={colors.grammar} style={{ marginTop: 8 }}>{t(error)}</T> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  task: { marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.brandSoft },
});
