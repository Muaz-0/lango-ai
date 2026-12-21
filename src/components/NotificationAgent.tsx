// Keeps this device's notifications in step with the learner's choices and data. Renders nothing.
// - Taps on notifications open the right screen (useNotificationRouting).
// - After a session is saved, or a choice changes, today's daily report and Sunday's weekly report are
//   scheduled again with the real numbers. Nothing happens for learners who never turned them on.
// - A mistake newly mastered (by evidence, see statusOf) is announced once, if achievements are on.
import { useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { ownSessions, useStore } from '@/lib/store';
import { notifyAchievement, refreshReports, useNotificationRouting } from '@/lib/notifications';
import { prefsOf } from '@/lib/notify';
import { skillTitle } from '@/lib/skillText';
import { dayStart } from '@/lib/home';
import { tr } from '@/lib/i18n';

export function NotificationAgent() {
  const { ready, profile, sessions, learning } = useStore();
  const exists = useMemo(() => ({
    skill: (id: string) => learning.skills.some((s) => s.id === id),
    session: (id: string) => sessions.some((s) => s.id === id),
  }), [learning, sessions]);
  useNotificationRouting(exists, ready && Platform.OS !== 'web', profile?.notify);

  const prefs = profile?.notify;
  const choiceKey = JSON.stringify(prefsOf(prefs));
  const latest = sessions[0]?.id ?? '';
  useEffect(() => {
    if (!ready || !profile || Platform.OS === 'web') return;
    // Learners who never turned reports on: nothing at all (not even a storage read).
    if (!prefs?.daily && !prefs?.weekly && !profile.notify) return;
    const from = dayStart(Date.now());
    const today = ownSessions(sessions).filter((s) => s.createdAt >= from);
    // Ids are kept on the device only, and nothing is rescheduled when nothing changed.
    refreshReports(prefs, { day: from, words: today.reduce((a, s) => a + s.wordCount, 0), sessions: today.length }).catch(() => {});
    // Only a new session or a changed choice can change the reports.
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
    // Mastered just now on this device: a target mastered earlier and merged in by a sync is not news.
    const fresh = learning.skills.find((s) => s.status === 'mastered' && !was.has(s.id) && (s.masteredAt || 0) > Date.now() - 10 * 60 * 1000);
    if (fresh) notifyAchievement(prefs, tr('You improved one of your recurring mistakes'), tr('Mastered: {x}', { x: skillTitle(fresh) }), fresh.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mastered]);
  return null;
}
