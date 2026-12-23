// Practice reminders: pick the days and time. Nothing is scheduled until the learner saves.
import { useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Card, T, tap } from './ui';
import { useStore } from '@/lib/store';
import { calendarFile, cancelReminder, downloadCalendar, reminderSupport, scheduleReminder } from '@/lib/reminders';
import { shareUrl } from '@/lib/share';
import { colors, radius } from '@/lib/theme';
import { dayLetter, ltr, tr } from '@/lib/i18n';

const pad = (n: number) => String(n).padStart(2, '0');

/** `bare`: no title, for use inside a section that already names it (Profile). */
export function ReminderCard({ bare = false }: { bare?: boolean } = {}) {
  const { profile, patchProfile } = useStore();
  const saved = profile?.reminder || null;
  const support = reminderSupport();
  const [editing, setEditing] = useState(!saved);
  const [hour, setHour] = useState(saved?.hour ?? 19);
  const [minute, setMinute] = useState(saved?.minute ?? 0);
  const [days, setDays] = useState<number[]>(saved?.days ?? [1, 2, 3, 4, 5]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; settings?: boolean; good?: boolean } | null>(null);

  const toggleDay = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()));
  const time = ltr(`${pad(hour)}:${pad(minute)}`);

  async function save() {
    if (!days.length) return setMsg({ text: tr('Pick at least one day.') });
    tap();
    setBusy(true);
    setMsg(null);
    if (support === 'calendar') {
      const ok = downloadCalendar(calendarFile(hour, minute, days, shareUrl() || 'https://lango-ai-alpha.vercel.app'));
      setBusy(false);
      if (ok) {
        patchProfile({ reminder: { hour, minute, days, ids: [], createdAt: Date.now() } });
        setEditing(false);
        setMsg({ text: tr('Open the downloaded file to add the reminder to your calendar.'), good: true });
      }
      return;
    }
    const r = await scheduleReminder(hour, minute, days, saved);
    setBusy(false);
    if (r.ok) {
      patchProfile({ reminder: r.reminder });
      setEditing(false);
      setMsg({ text: tr('Reminder set.'), good: true });
    } else if (r.reason === 'denied') {
      setMsg({ text: tr('Notifications are off for Lango. Turn them on in Settings to get reminders.'), settings: true });
    } else {
      setMsg({ text: tr('Could not set the reminder. Please try again.') });
    }
  }

  async function remove() {
    tap();
    await cancelReminder(saved);
    patchProfile({ reminder: null });
    setEditing(true);
    setMsg({ text: support === 'calendar' ? tr('Removed here. Delete the event in your calendar app to stop it there.') : tr('Reminder turned off.') });
  }

  if (support === 'update') {
    return (
      <Card>
        {bare ? null : <Head />}
        <T size={13} color={colors.inkSoft} style={{ marginTop: bare ? 0 : 8 }}>{tr('Reminders need the latest version of the app. Update Lango to set them.')}</T>
      </Card>
    );
  }

  return (
    <Card>
      {bare ? null : <Head />}
      {saved && !editing ? (
        <>
          <T size={14} style={{ marginTop: 8 }}>{tr('{time} on {days}', { time, days: saved.days.map((d) => dayLetter(d)).join(' ') })}</T>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <Button label={tr('Edit')} icon="create-outline" variant="secondary" onPress={() => { tap(); setEditing(true); setMsg(null); }} style={{ flex: 1 }} />
            <Button label={tr('Turn off')} icon="notifications-off-outline" variant="secondary" onPress={remove} style={{ flex: 1 }} />
          </View>
        </>
      ) : (
        <>
          <T size={13} color={colors.inkSoft} style={{ marginTop: 6 }}>
            {support === 'calendar' ? tr('Browsers cannot remind you when Lango is closed, so we make a calendar event you can add to your calendar app.') : tr('Pick when you want to practice. We ask for permission when you save.')}
          </T>
          <View style={styles.days}>
            {[0, 1, 2, 3, 4, 5, 6].map((d) => {
              const on = days.includes(d);
              return (
                <Pressable key={d} onPress={() => { tap(); toggleDay(d); }} style={[styles.day, on && styles.dayOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                  <T w="semibold" size={13} color={on ? colors.white : colors.inkSoft}>{dayLetter(d)}</T>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.timeRow}>
            <Stepper label={tr('Hour')} value={pad(hour)} onMinus={() => setHour((h) => (h + 23) % 24)} onPlus={() => setHour((h) => (h + 1) % 24)} />
            <T w="bold" size={22}>:</T>
            <Stepper label={tr('Minute')} value={pad(minute)} onMinus={() => setMinute((m) => (m + 45) % 60)} onPlus={() => setMinute((m) => (m + 15) % 60)} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            {saved ? <Button label={tr('Cancel')} variant="secondary" onPress={() => { setEditing(false); setMsg(null); }} style={{ flex: 1 }} /> : null}
            <Button label={support === 'calendar' ? tr('Add to calendar') : tr('Save reminder')} icon={support === 'calendar' ? 'calendar' : 'notifications'} loading={busy} onPress={save} style={{ flex: 1 }} />
          </View>
        </>
      )}
      {msg ? (
        <View style={{ marginTop: 10 }}>
          <T size={13} color={msg.good ? colors.good : colors.grammar}>{msg.text}</T>
          {msg.settings && Platform.OS !== 'web' ? (
            <Pressable onPress={() => Linking.openSettings()} style={{ marginTop: 4 }} accessibilityRole="button">
              <T w="semibold" size={13} color={colors.brand}>{tr('Open settings')}</T>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

function Head() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name="alarm-outline" size={20} color={colors.brand} />
      <T w="semibold" size={15}>{tr('Practice reminders')}</T>
    </View>
  );
}

export function Stepper({ label, value, onMinus, onPlus }: { label: string; value: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={styles.stepper} accessibilityLabel={`${label} ${value}`}>
      <Pressable onPress={() => { tap(); onMinus(); }} hitSlop={8} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`${label} -`}>
        <Ionicons name="remove" size={18} color={colors.ink} />
      </Pressable>
      <T w="bold" size={22} style={{ minWidth: 34, textAlign: 'center' }}>{ltr(value)}</T>
      <Pressable onPress={() => { tap(); onPlus(); }} hitSlop={8} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`${label} +`}>
        <Ionicons name="add" size={18} color={colors.ink} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  days: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, gap: 4 },
  day: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cardMuted },
  dayOn: { backgroundColor: colors.brand },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 14, direction: 'ltr' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.cardMuted, borderRadius: radius.md, padding: 6 },
  stepBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
});
