// Keeps this device's notifications in step with the learner's choices and data. Renders nothing.
// - Taps on notifications open the right screen (useNotificationRouting).
// - After a session is saved, or a choice changes, today's daily report and Sunday's weekly report are
//   scheduled again with the real numbers. Nothing happens for learners who never turned them on.
// - A mistake newly mastered (by evidence, see statusOf) is announced once, if achievements are on.
import { useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { ownSessions, useStore } from '@/lib/store';
import { notifyAchievement, scheduleReports, useNotificationRouting } from '@/lib/notifications';
import { prefsOf } from '@/lib/notify';
import { skillTitle } from '@/lib/skillText';
import { dayStart } from '@/lib/home';
import { tr } from '@/lib/i18n';

export function NotificationAgent() {
  const { ready, profile, sessions, learning, patchProfile } = useStore();
  const exists = useMemo(() => ({
    skill: (id: string) => learning.skills.some((s) => s.id === id),
    session: (id: string) => sessions.some((s) => s.id === id),
  }), [learning, sessions]);
  useNotificationRouting(exists, ready && Platform.OS !== 'web', profile?.notify);

  const prefs = profile?.notify;
  const { scheduled: _ids, ...choices } = prefsOf(prefs) as ReturnType<typeof prefsOf> & { scheduled?: string[] };
  const choiceKey = JSON.stringify(choices);
  const latest = sessions[0]?.id ?? '';
  useEffect(() => {
    if (!ready || !profile || Platform.OS === 'web') return;
    const q = prefsOf(prefs);
    if (!q.daily && !q.weekly && !prefs?.scheduled?.length) return;
    const from = dayStart(Date.now());
    const today = ownSessions(sessions).filter((s) => s.createdAt >= from);
    let live = true;
    scheduleReports(prefs, { words: today.reduce((a, s) => a + s.wordCount, 0), sessions: today.length }).then((ids) => {
      if (live) patchProfile((p) => ({ notify: { ...p.notify, scheduled: ids } }));
    });
    return () => { live = false; };
    // Only a new session or a changed choice reschedules; the ids saved here must not start it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, latest, choiceKey]);

  const mastered = learning.skills.filter((s) => s.status === 'mastered').map((s) => s.id).join('|');
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    const before = seen.current;
    seen.current = mastered;
    if (before === null || Platform.OS === 'web') return;
    const was = new Set(before.split('|'));
    const fresh = learning.skills.find((s) => s.status === 'mastered' && !was.has(s.id));
    if (fresh) notifyAchievement(prefs, tr('You improved one of your recurring mistakes'), tr('Mastered: {x}', { x: skillTitle(fresh) }), fresh.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mastered]);
  return null;
}
