// After a spoken session: what changed since the last one, the next challenge, and an optional
// reminder. Text in the practiced language uses `content` so Arabic reads right to left.
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, Card, Chip, SectionTitle, T, tap } from './ui';
import { ListenButton } from './Voice';
import { SKILL_LABEL, STEP_LABELS, recurringOf, type Plan } from '@/lib/coachPlan';
import { compareWithPrevious, type MetricKey } from '@/lib/progress';
import { canSchedule, cancelReminder, openCalendar, openNotificationSettings, scheduleReminder } from '@/lib/reminders';
import { useStore } from '@/lib/store';
import { arDate, arTime, dirIcon, getLang, isRTL, latinDate, startBorder, tr } from '@/lib/i18n';
import { colors, radius } from '@/lib/theme';
import type { Session, Skill } from '@/lib/types';

const SKILL_COLOR: Record<Skill, string> = {
  fillers: colors.filler,
  vocabulary: colors.vocab,
  grammar: colors.grammar,
  sentences: colors.pron,
  fluency: colors.violet1,
  levelup: colors.gold,
};

const METRIC_LABEL: Record<MetricKey, string> = {
  fillers: 'Filler words',
  grammar: 'Grammar fixes needed',
  wording: 'Better word suggestions',
  variety: 'Word variety',
  pauses: 'Pauses over 2 seconds',
  restarts: 'Restarted words',
  hedges: 'Hedging phrases (I think, maybe)',
};

/* ------------------------------------------------------------------ */
/* Progress since the last session                                      */
/* ------------------------------------------------------------------ */

/** What improved since the previous spoken session, what keeps coming back, and the focus next. */
export function ProgressSince({ s, plan }: { s: Session; plan: Plan | null }) {
  const { sessions } = useStore();
  const cmp = useMemo(() => compareWithPrevious(s, sessions), [s, sessions]);
  const recurring = useMemo(() => recurringOf(s, sessions), [s, sessions]);
  if (s.source !== 'voice') return null;

  if (!cmp) {
    const first = !sessions.some((x) => x.source === 'voice' && (x.target ?? 'en') === (s.target ?? 'en') && x.createdAt < s.createdAt);
    return (
      <>
        <SectionTitle>{tr('Your progress')}</SectionTitle>
        <Card muted>
          <View style={styles.rowTop}>
            <Ionicons name="flag-outline" size={18} color={colors.inkSoft} />
            <T size={14} color={colors.inkSoft} style={{ flex: 1 }}>
              {tr(first ? 'This is your starting point. Your next sessions will be compared with this one.' : 'This session or the one before it was too short to compare fairly.')}
            </T>
          </View>
        </Card>
      </>
    );
  }

  return (
    <>
      <SectionTitle>{tr('Since your last session')}</SectionTitle>
      <Card>
        {cmp.improved.length ? (
          <>
            <T w="bold" size={13} color={colors.good}>{tr('IMPROVED')}</T>
            {cmp.improved.map((c) => <ChangeRow key={c.key} label={tr(METRIC_LABEL[c.key])} before={c.before} after={c.after} color={colors.good} />)}
          </>
        ) : (
          <T size={14} color={colors.inkSoft}>{tr('No clear change yet compared with your last session. That is normal: habits take a few tries.')}</T>
        )}
        {recurring.length ? (
          <>
            <T w="bold" size={13} color={colors.filler} style={{ marginTop: 14 }}>{tr('STILL COMING UP')}</T>
            {recurring.map((w) => (
              <View key={w.skill} style={[styles.rowTop, { marginTop: 6 }]}>
                <View style={[styles.dot, { backgroundColor: SKILL_COLOR[w.skill] }]} />
                <T size={14} style={{ flex: 1 }}><T w="semibold" size={14}>{tr(SKILL_LABEL[w.skill])}</T>{`: ${w.why}`}</T>
              </View>
            ))}
          </>
        ) : null}
        {cmp.slipped.length ? (
          <>
            <T w="bold" size={13} color={colors.inkFaint} style={{ marginTop: 14 }}>{tr('A LITTLE HIGHER THIS TIME')}</T>
            {cmp.slipped.map((c) => <ChangeRow key={c.key} label={tr(METRIC_LABEL[c.key])} before={c.before} after={c.after} color={colors.inkFaint} />)}
          </>
        ) : null}
        {plan ? (
          <View style={[styles.rowTop, styles.focus]}>
            <Ionicons name="navigate" size={16} color={colors.brand} />
            <T size={14} style={{ flex: 1 }}>{tr('Focus next: {skill}', { skill: tr(SKILL_LABEL[plan.skill]) })}</T>
          </View>
        ) : null}
        <T size={11} color={colors.inkFaint} style={{ marginTop: 12 }}>{tr('Compared with your session from {date}, by counting what each recording shows.', { date: fmtDay(new Date(cmp.previous.createdAt)) })}</T>
      </Card>
    </>
  );
}

function ChangeRow({ label, before, after, color }: { label: string; before: string; after: string; color: string }) {
  return (
    <View style={{ marginTop: 6 }}>
      <T w="medium" size={14}>{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <T size={13} color={colors.inkSoft}>{before}</T>
        <Ionicons name={dirIcon('arrow-forward')} size={13} color={color} />
        <T w="semibold" size={13} color={color}>{after}</T>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* The next challenge                                                   */
/* ------------------------------------------------------------------ */

/** Four steps: find your patterns, targeted practice, apply it, level up. */
export function Steps({ step }: { step: number }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {STEP_LABELS.map((_, i) => (
          <View key={i} style={[styles.stepBar, { backgroundColor: i < step ? colors.brand : colors.line }]} />
        ))}
      </View>
      <T size={12} color={colors.inkSoft} style={{ marginTop: 6 }}>{tr('Step {n} of 4: {name}', { n: step, name: tr(STEP_LABELS[step - 1]) })}</T>
    </View>
  );
}

export function NextChallengeCard({ plan, tip, canSpeak, compact }: { plan: Plan; tip?: string; canSpeak?: boolean; compact?: boolean }) {
  const router = useRouter();
  const color = SKILL_COLOR[plan.skill];
  const start = () => {
    tap();
    router.push({ pathname: '/practice', params: { challenge: plan.from } });
  };
  return (
    <Card style={[startBorder(4, colors.brand), { marginBottom: compact ? 16 : 0 }]}>
      <Steps step={plan.step} />
      <View style={[styles.tag, { backgroundColor: `${color}1A`, marginTop: 12 }]}>
        <T w="semibold" size={12} color={color}>{tr(SKILL_LABEL[plan.skill])}</T>
      </View>
      <T w="bold" size={18} style={{ marginTop: 8 }} content>{plan.title}</T>
      {plan.note ? <T size={13} color={colors.brand} style={{ marginTop: 4 }}>{plan.note}</T> : null}
      <T size={14} color={colors.inkSoft} style={{ marginTop: 8 }}>{plan.why}</T>
      {compact ? null : (
        <>
          <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 12 }}>{tr('WHAT TO DO')}</T>
          <T size={14} style={{ marginTop: 2 }}>{plan.how}</T>
          {plan.model ? (
            <View style={styles.model}>
              <T size={14} style={{ flex: 1 }} content>{plan.model}</T>
              {canSpeak ? <ListenButton id={`challenge-${plan.from}`} text={plan.model} target={plan.target} compact /> : null}
            </View>
          ) : null}
          <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 12 }}>{tr("WHAT YOU'LL LEARN")}</T>
          <T size={14} style={{ marginTop: 2 }}>{plan.learn}</T>
          {tip ? <T size={13} color={colors.inkSoft} style={{ marginTop: 10, fontStyle: 'italic' }}>{tr('Coach tip: {tip}', { tip })}</T> : null}
        </>
      )}
      <View style={[styles.rowTop, { marginTop: 12, alignItems: 'center' }]}>
        <Ionicons name="time-outline" size={15} color={colors.inkFaint} />
        <T size={13} color={colors.inkFaint}>{tr('About {n} min', { n: plan.minutes })}</T>
      </View>
      <Button label={tr('Start this challenge')} icon="mic" onPress={start} style={{ marginTop: 12 }} />
      <T size={12} color={colors.inkFaint} style={{ marginTop: 8, textAlign: 'center' }}>{tr('Optional. Practice anything you like, any time.')}</T>
    </Card>
  );
}

/** On the Practice screen while doing a challenge: what to do and what to talk about. */
export function ChallengeBanner({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const color = SKILL_COLOR[plan.skill];
  // Topics in other languages come with their English meaning, shown when the app is in English (as on Practice).
  const meaning = getLang() === 'en' ? plan.prompt.en : '';
  return (
    <Card style={[startBorder(4, colors.brand), { marginTop: 18 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T w="semibold" size={12} color={colors.brand}>{tr('YOUR CHALLENGE')}</T>
          <T w="bold" size={17} style={{ marginTop: 2 }} content>{plan.title}</T>
        </View>
        <Pressable onPress={() => { tap(); onClose(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Leave the challenge')}>
          <Ionicons name="close" size={22} color={colors.inkFaint} />
        </Pressable>
      </View>
      <View style={[styles.tag, { backgroundColor: `${color}1A`, marginTop: 8 }]}>
        <T w="semibold" size={12} color={color}>{`${tr(SKILL_LABEL[plan.skill])} · ${tr(STEP_LABELS[plan.step - 1])}`}</T>
      </View>
      <T size={14} style={{ marginTop: 10 }}>{plan.how}</T>
      {plan.model ? <View style={styles.model}><T size={14} style={{ flex: 1 }} content>{plan.model}</T></View> : null}
      <T w="semibold" size={12} color={colors.inkFaint} style={{ marginTop: 12 }}>{tr('TOPIC')}</T>
      <T w="medium" size={15} style={{ marginTop: 2 }} content>{plan.prompt.text}</T>
      {meaning ? <T size={12} color={colors.inkSoft}>{meaning}</T> : null}
      <View style={[styles.rowTop, { marginTop: 10, alignItems: 'center' }]}>
        <Ionicons name="time-outline" size={15} color={colors.inkFaint} />
        <T size={13} color={colors.inkFaint}>{tr('About {n} min', { n: plan.minutes })}</T>
      </View>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Reminder                                                            */
/* ------------------------------------------------------------------ */

function timeText(d: Date) {
  if (isRTL()) return arTime(d);
  return latinDate(d)?.time ?? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function fmtDay(d: Date) {
  if (isRTL()) return arDate(d);
  return latinDate(d)?.date ?? d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** "Tomorrow, 7:00 PM", or the date for later days. */
export function fmtWhen(d: Date) {
  const time = timeText(d);
  const now = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(now.getDate() + 1);
  if (sameDay(d, now)) return tr('Today, {time}', { time });
  if (sameDay(d, tomorrow)) return tr('Tomorrow, {time}', { time });
  return `${fmtDay(d)}${isRTL() ? '، ' : ', '}${time}`;
}

/** Tomorrow at the hour they practiced, between 8 in the morning and 9 at night. */
function suggestedTime(s: Session) {
  const was = new Date(s.createdAt);
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(Math.min(21, Math.max(8, was.getHours())), was.getMinutes() < 30 ? 0 : 30, 0, 0);
  return d;
}

function at(daysAhead: number, hour: number, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, minute, 0, 0);
  return d;
}

type Phase = 'offer' | 'pick' | 'set' | 'calendar' | 'denied' | 'failed';

/**
 * Offers a reminder for the next session. Nothing is scheduled until the person taps to agree, and it
 * only says "set" once the phone confirms the reminder is in its schedule.
 */
export function ReminderOffer({ s, plan, progressed }: { s: Session; plan: Plan; progressed: boolean }) {
  const { profile, patchProfile } = useStore();
  const [phase, setPhase] = useState<Phase>('offer');
  const [busy, setBusy] = useState(false);
  const suggested = useMemo(() => suggestedTime(s), [s]);
  const [day, setDay] = useState(1);
  const [time, setTime] = useState<[number, number]>([suggested.getHours(), suggested.getMinutes()]);
  const native = canSchedule();
  const [now] = useState(() => Date.now());
  const current = profile?.reminder && profile.reminder.at > now ? profile.reminder : null;

  if (!profile || (profile.reminderSkipped === s.id && !current && phase === 'offer')) return null;

  const title = tr('Time for your next Lango challenge');
  const body = tr('{title}: about {n} min', { title: plan.title, n: plan.minutes });

  const accept = async (when: Date) => {
    if (busy) return;
    setBusy(true);
    try {
      if (!native) {
        openCalendar(when, title, body);
        setPhase('calendar');
        return;
      }
      if (current) await cancelReminder(current.id);
      const r = await scheduleReminder(when, title, body, '/practice?challenge=next');
      if (r.ok) {
        patchProfile({ reminder: { id: r.id, at: when.getTime(), skill: plan.skill } });
        tap('success');
        setPhase('set');
      } else {
        if (current) patchProfile({ reminder: undefined });
        setPhase(r.reason === 'denied' ? 'denied' : 'failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!current) return;
    await cancelReminder(current.id);
    patchProfile({ reminder: undefined });
    setPhase('offer');
  };

  const picked = at(day, time[0], time[1]);
  const headline = progressed
    ? tr("You're making progress! Let's work on {skill} next.", { skill: inSentence(tr(SKILL_LABEL[plan.skill])) })
    : tr('Ready for your next challenge tomorrow?');

  return (
    <Card muted style={{ marginTop: 12 }}>
      <View style={styles.rowTop}>
        <Ionicons name="notifications-outline" size={18} color={colors.brand} />
        <View style={{ flex: 1 }}>
          {current && phase !== 'pick' ? (
            <>
              <T w="semibold" size={15}>{tr('Reminder set for {when}', { when: fmtWhen(new Date(current.at)) })}</T>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{tr('Lango will send a notification on this phone.')}</T>
              <View style={styles.actions}>
                <Pressable onPress={() => setPhase('pick')} hitSlop={6} accessibilityRole="button"><T w="semibold" size={14} color={colors.brand}>{tr('Change')}</T></Pressable>
                <Pressable onPress={cancel} hitSlop={6} accessibilityRole="button"><T w="semibold" size={14} color={colors.inkSoft}>{tr('Cancel reminder')}</T></Pressable>
              </View>
            </>
          ) : phase === 'calendar' ? (
            <>
              <T w="semibold" size={15}>{tr('We opened Google Calendar')}</T>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{tr('Save the event there to get a reminder. Lango cannot send reminders from the browser.')}</T>
            </>
          ) : phase === 'denied' ? (
            <>
              <T w="semibold" size={15}>{tr('Notifications are off for Lango')}</T>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{tr('So no reminder was set. Turn them on in Settings, or add the reminder to your calendar.')}</T>
              <View style={styles.actions}>
                <Pressable onPress={openNotificationSettings} hitSlop={6} accessibilityRole="button"><T w="semibold" size={14} color={colors.brand}>{tr('Open Settings')}</T></Pressable>
                <Pressable onPress={() => { openCalendar(picked, title, body); setPhase('calendar'); }} hitSlop={6} accessibilityRole="button"><T w="semibold" size={14} color={colors.brand}>{tr('Add to calendar')}</T></Pressable>
              </View>
            </>
          ) : phase === 'failed' ? (
            <>
              <T w="semibold" size={15}>{tr('The reminder could not be set')}</T>
              <View style={styles.actions}>
                <Pressable onPress={() => setPhase('offer')} hitSlop={6} accessibilityRole="button"><T w="semibold" size={14} color={colors.brand}>{tr('Try again')}</T></Pressable>
                <Pressable onPress={() => { openCalendar(picked, title, body); setPhase('calendar'); }} hitSlop={6} accessibilityRole="button"><T w="semibold" size={14} color={colors.brand}>{tr('Add to calendar')}</T></Pressable>
              </View>
            </>
          ) : phase === 'pick' ? (
            <>
              <T w="semibold" size={15}>{tr('Pick a day and time')}</T>
              <View style={styles.chips}>
                {[1, 2, 3].map((d) => <Chip key={d} label={tr(d === 1 ? 'Tomorrow' : 'In {n} days', { n: d })} active={day === d} onPress={() => setDay(d)} />)}
              </View>
              <View style={styles.chips}>
                {uniqueTimes([[suggested.getHours(), suggested.getMinutes()], [9, 0], [13, 0], [19, 0]]).map(([h, m]) => (
                  <Chip key={`${h}:${m}`} label={timeText(at(0, h, m))} active={time[0] === h && time[1] === m} onPress={() => setTime([h, m])} />
                ))}
              </View>
              <Button label={tr(native ? 'Remind me {when}' : 'Add to calendar for {when}', { when: fmtWhen(picked) })} onPress={() => accept(picked)} loading={busy} style={{ marginTop: 12 }} />
              <Pressable onPress={() => setPhase('offer')} hitSlop={6} style={{ marginTop: 10, alignSelf: 'center' }} accessibilityRole="button"><T size={14} color={colors.inkSoft}>{tr('Back')}</T></Pressable>
            </>
          ) : phase === 'set' ? null : (
            <>
              <T w="semibold" size={15}>{headline}</T>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 2 }}>{tr(native ? 'Want a reminder? Lango will only send one if you say yes.' : 'Want a reminder? You can add it to your calendar.')}</T>
              <Button label={tr(native ? 'Remind me {when}' : 'Add to calendar for {when}', { when: fmtWhen(suggested) })} onPress={() => accept(suggested)} loading={busy} style={{ marginTop: 12 }} />
              <View style={[styles.actions, { justifyContent: 'center' }]}>
                <Pressable onPress={() => setPhase('pick')} hitSlop={6} accessibilityRole="button"><T w="semibold" size={14} color={colors.brand}>{tr('Pick another time')}</T></Pressable>
                <Pressable onPress={() => patchProfile({ reminderSkipped: s.id })} hitSlop={6} accessibilityRole="button"><T w="semibold" size={14} color={colors.inkSoft}>{tr('Not now')}</T></Pressable>
              </View>
            </>
          )}
        </View>
      </View>
    </Card>
  );
}

/** A skill name inside a sentence: lower case where the language writes it that way (not German nouns). */
const inSentence = (label: string) => (['en', 'fr', 'es'].includes(getLang()) ? label.toLowerCase() : label);

function uniqueTimes(list: [number, number][]) {
  const seen = new Set<string>();
  return list.filter(([h, m]) => (seen.has(`${h}:${m}`) ? false : (seen.add(`${h}:${m}`), true)));
}

/** Results screen: progress, then the next challenge and a reminder offer, for the newest spoken session. */
export function AfterSession({ s, plan, tip, canSpeak }: { s: Session; plan: Plan | null; tip?: string; canSpeak: boolean }) {
  const { sessions } = useStore();
  const progressed = useMemo(() => (compareWithPrevious(s, sessions)?.improved.length ?? 0) > 0, [s, sessions]);
  return (
    <>
      <ProgressSince s={s} plan={plan} />
      {plan ? (
        <>
          <SectionTitle>{tr('Your Next Challenge')}</SectionTitle>
          <NextChallengeCard plan={plan} tip={tip} canSpeak={canSpeak} />
          <ReminderOffer s={s} plan={plan} progressed={progressed} />
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  rowTop: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
  focus: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line, alignItems: 'center' },
  stepBar: { flex: 1, height: 5, borderRadius: 3 },
  tag: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  model: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, backgroundColor: colors.goodSoft, borderRadius: radius.sm, padding: 10 },
  actions: { flexDirection: 'row', gap: 18, marginTop: 10, flexWrap: 'wrap' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
});
