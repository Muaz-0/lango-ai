// Notification choices: daily report, weekly report, practice reminders and achievements, the time they
// arrive and quiet hours. Everything starts off. Permission is asked only when the learner turns a
// category on, after this screen has said what they get. Saying no keeps the rest of Lango working.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { Button, Card, Header, Screen, SectionTitle, T, tap } from '@/components/ui';
import { ReminderCard, Stepper } from '@/components/ReminderCard';
import { useStore } from '@/lib/store';
import { askPermission, openSystemSettings, permission, PUSH_ENABLED, registerPush, unregisterPush, type Permission } from '@/lib/notifications';
import { deliveryTime, prefsOf } from '@/lib/notify';
import { colors, radius, space } from '@/lib/theme';
import { ltr, tr } from '@/lib/i18n';
import type { NotifyPrefs } from '@/lib/types';

const pad = (n: number) => String(n).padStart(2, '0');
type Key = 'daily' | 'weekly' | 'achievements';
const ROWS: { key: Key; icon: keyof typeof Ionicons.glyphMap; title: string; sub: string }[] = [
  { key: 'daily', icon: 'today-outline', title: 'Daily report', sub: 'On days you speak: your words and what you worked on.' },
  { key: 'weekly', icon: 'stats-chart-outline', title: 'Weekly report', sub: 'Every Sunday: how your speaking changed this week.' },
  { key: 'achievements', icon: 'trophy-outline', title: 'Learning achievements', sub: 'Only real milestones, like a recurring mistake mastered.' },
];

export default function Notifications() {
  const { profile, patchProfile } = useStore();
  const [perm, setPerm] = useState<Permission | null>(null);
  const [msg, setMsg] = useState('');
  // Steppers change a draft; it is saved once, shortly after the last tap (or when the screen closes),
  // so tapping +/- ten times is one write, one reschedule and at most one server call.
  const [draft, setDraft] = useState<Partial<NotifyPrefs>>({});
  const q = prefsOf({ ...profile?.notify, ...draft });
  const web = Platform.OS === 'web';

  // Read again whenever the screen opens or the app comes back (the learner may have changed system settings).
  useFocusEffect(useCallback(() => {
    let live = true;
    const read = () => permission().then((p) => { if (live) setPerm(p); });
    read();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') read(); });
    return () => { live = false; sub.remove(); };
  }, []));

  const save = (patch: Partial<NotifyPrefs>) => {
    const next = { ...profile?.notify, ...patch };
    patchProfile((p) => ({ notify: { ...p.notify, ...patch } }));
    if (PUSH_ENABLED) {
      const any = next.daily || next.weekly || next.achievements || !!profile?.reminder;
      (any ? registerPush(next) : unregisterPush()).catch(() => {});
    }
  };
  const step = (patch: Partial<NotifyPrefs>) => setDraft((d) => ({ ...d, ...patch }));
  const pending = useRef<Partial<NotifyPrefs>>({});
  const saveRef = useRef(save);
  useEffect(() => { pending.current = draft; saveRef.current = save; });
  useEffect(() => {
    if (!Object.keys(draft).length) return;
    const t = setTimeout(() => { saveRef.current(draft); setDraft({}); }, 600);
    return () => clearTimeout(t);
  }, [draft]);
  // Leaving the screen within the wait still saves the last change.
  useEffect(() => () => { if (Object.keys(pending.current).length) saveRef.current(pending.current); }, []);

  async function toggle(key: Key, on: boolean) {
    setMsg('');
    if (!on) return save({ ...draft, [key]: false });
    const p = perm === 'granted' ? 'granted' : await askPermission();
    setPerm(p);
    if (p === 'granted') save({ ...draft, [key]: true });
    else if (p === 'denied') setMsg(tr('Notifications are turned off for Lango in your phone settings. Everything else keeps working.'));
    else setMsg(tr('This device cannot show notifications from Lango.'));
  }

  const when = deliveryTime(q);
  const moved = when.hour !== q.hour || when.minute !== q.minute;

  return (
    <Screen>
      <Header title={tr('Notifications')} />
      <ScrollView contentContainerStyle={styles.page}>
        <Card style={styles.intro}>
          <Ionicons name="notifications" size={22} color={colors.brand} />
          <T size={14} style={{ flex: 1 }}>{tr('Lango can tell you when your reports are ready and remind you to practice. Only what you turn on, never more than once a day, and never during quiet hours.')}</T>
        </Card>

        {web ? (
          <Card style={{ marginTop: space.md }}>
            <T size={14} color={colors.inkSoft}>{tr('Browsers cannot notify you when Lango is closed. Reports and reminders work in the phone app. On the web you can add practice reminders to your calendar below.')}</T>
          </Card>
        ) : perm === 'denied' ? (
          <Card style={[styles.warn, { marginTop: space.md }]}>
            <T size={14}>{tr('Notifications are turned off for Lango in your phone settings. Everything else keeps working.')}</T>
            <Button label={tr('Open settings')} icon="settings-outline" variant="secondary" onPress={openSystemSettings} style={{ marginTop: 10 }} />
          </Card>
        ) : null}

        {!web ? (
          <>
            <SectionTitle>{tr('Reports and achievements')}</SectionTitle>
            <Card style={{ paddingVertical: 6 }}>
              {ROWS.map((r, i) => (
                <View key={r.key} style={[styles.row, i > 0 && styles.line]}>
                  <Ionicons name={r.icon} size={20} color={colors.brand} />
                  <View style={{ flex: 1 }}>
                    <T w="semibold" size={15}>{tr(r.title)}</T>
                    <T size={12} color={colors.inkSoft}>{tr(r.sub)}</T>
                  </View>
                  <Switch
                    value={!!q[r.key]}
                    onValueChange={(v) => { tap(); toggle(r.key, v); }}
                    trackColor={{ true: colors.brand, false: colors.line }}
                    thumbColor={colors.white}
                    accessibilityLabel={tr(r.title)}
                  />
                </View>
              ))}
            </Card>
            {msg ? <T size={13} color={colors.grammar} style={{ marginTop: 8 }}>{msg}</T> : null}

            <SectionTitle>{tr('When')}</SectionTitle>
            <Card>
              <T size={13} color={colors.inkSoft}>{tr('Reports arrive at')}</T>
              <View style={styles.time}>
                <Stepper label={tr('Hour')} value={pad(q.hour)} onMinus={() => step({ hour: (q.hour + 23) % 24 })} onPlus={() => step({ hour: (q.hour + 1) % 24 })} />
                <T w="bold" size={22}>:</T>
                <Stepper label={tr('Minute')} value={pad(q.minute)} onMinus={() => step({ minute: (q.minute + 45) % 60 })} onPlus={() => step({ minute: (q.minute + 15) % 60 })} />
              </View>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 16 }}>{tr('Quiet hours (nothing arrives)')}</T>
              <View style={styles.time}>
                <Stepper label={tr('From')} value={pad(q.quietStart)} onMinus={() => step({ quietStart: (q.quietStart + 23) % 24 })} onPlus={() => step({ quietStart: (q.quietStart + 1) % 24 })} />
                <T w="bold" size={16} color={colors.inkSoft}>–</T>
                <Stepper label={tr('To')} value={pad(q.quietEnd)} onMinus={() => step({ quietEnd: (q.quietEnd + 23) % 24 })} onPlus={() => step({ quietEnd: (q.quietEnd + 1) % 24 })} />
              </View>
              {moved ? <T size={12} color={colors.inkSoft} style={{ marginTop: 10 }}>{tr('That time is inside your quiet hours, so reports arrive at {time} instead.', { time: ltr(`${pad(when.hour)}:${pad(when.minute)}`) })}</T> : null}
            </Card>
          </>
        ) : null}

        <View style={{ marginTop: space.xxl }}><ReminderCard /></View>

        {__DEV__ ? (
          <View style={styles.dev}>
            <T size={11} color={colors.inkFaint}>{`Push delivery: ${PUSH_ENABLED ? 'enabled in this build' : 'disabled (EXPO_PUBLIC_PUSH_NOTIFICATIONS_ENABLED is not true)'} · permission: ${perm ?? '…'}`}</T>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.xl, paddingBottom: space.xxxl, width: '100%', maxWidth: 640, alignSelf: 'center' },
  intro: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', backgroundColor: colors.brandSoft },
  warn: { borderWidth: 1.5, borderColor: colors.grammarSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  time: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 10, direction: 'ltr' },
  dev: { marginTop: space.xl, padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.cardMuted },
});
