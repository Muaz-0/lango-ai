// Learning records: every learning target with its status, and what the learner achieved lately.
// Text only. A recording is opened when its play button is tapped on the target's own page.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, Card, Header, Screen, SectionTitle, T, fmtDate } from '@/components/ui';
import { Loading } from '@/components/Loading';
import { SkillRow } from '@/components/SkillCard';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { isDue, priority } from '@/lib/skills';
import { skillTitle } from '@/lib/skillText';
import { colors, radius } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import type { Skill } from '@/lib/types';

/** Rows shown per list before "Show all". */
const FIRST = 12;

type Event = { at: number; icon: 'trophy' | 'ribbon' | 'checkmark-circle' | 'document-text'; color: string; text: string };

export default function Records() {
  const { ready, learning, mastery } = useStore();
  const { target } = usePracticeLanguage();
  const router = useRouter();
  const [now] = useState(() => Date.now());
  // Long histories: each list shows its first rows, the rest on request, so the page stays quick to open.
  const [whole, setWhole] = useState<Record<string, boolean>>({});

  const view = useMemo(() => {
    const mine = learning.skills.filter((s) => s.target === target).sort((a, b) => priority(b, now) - priority(a, now));
    const due = mine.filter((s) => s.status !== 'mastered' && isDue(s, now) && s.attempts.length > 0);
    const dueIds = new Set(due.map((s) => s.id));
    const events: Event[] = [];
    for (const s of mine) {
      const title = skillTitle(s);
      if (s.masteredAt) events.push({ at: s.masteredAt, icon: 'trophy', color: colors.gold, text: tr('Mastered: {title}', { title }) });
      if (s.confidentAt) events.push({ at: s.confidentAt, icon: 'ribbon', color: colors.vocab, text: tr('You felt confident with: {title}', { title }) });
      if (s.firstRightAt) events.push({ at: s.firstRightAt, icon: 'checkmark-circle', color: colors.good, text: tr('First time right: {title}', { title }) });
    }
    for (const m of mastery) if (m.status === 'mastered' && m.completedAt && m.target === target) events.push({ at: m.completedAt, icon: 'document-text', color: colors.brand, text: tr('Paragraph mastered') });
    return {
      total: mine.length,
      due,
      need: mine.filter((s) => (s.status === 'discovered' || s.status === 'learning') && !dueIds.has(s.id)),
      improving: mine.filter((s) => s.status === 'improving' && !dueIds.has(s.id)),
      learned: mine.filter((s) => s.status === 'mastered'),
      events: events.sort((a, b) => b.at - a.at).slice(0, 8),
    };
  }, [learning, mastery, target, now]);

  if (!ready) return <Loading />;
  const open = (s: Skill) => router.push({ pathname: '/progress', params: { id: s.id } });
  const list = (title: string, items: Skill[]) => (items.length ? (
    <>
      <SectionTitle>{title}</SectionTitle>
      {(whole[title] ? items : items.slice(0, FIRST)).map((s) => <SkillRow key={s.id} skill={s} now={now} onPress={() => open(s)} />)}
      {items.length > FIRST && !whole[title] ? (
        <Pressable onPress={() => setWhole((w) => ({ ...w, [title]: true }))} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'center', paddingVertical: 10 }}>
          <T w="semibold" size={14} color={colors.brand}>{tr('Show all {n}', { n: items.length })}</T>
        </Pressable>
      ) : null}
    </>
  ) : null);

  return (
    <Screen>
      <Header title={tr('Learning records')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/learn'))} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        {view.total === 0 ? (
          <Card style={{ alignItems: 'center', paddingVertical: 26 }}>
            <Ionicons name="ribbon-outline" size={34} color={colors.inkFaint} />
            <T w="semibold" size={16} style={{ marginTop: 10, textAlign: 'center' }}>{tr('Nothing recorded here yet')}</T>
            <T size={13} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>{tr('Your records fill up as you record sessions and practice your own mistakes.')}</T>
            <Button label={tr('Record a practice')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 16, alignSelf: 'stretch' }} />
          </Card>
        ) : (
          <>
            <View style={styles.stats}>
              <Stat value={view.learned.length} label={tr('Learned')} color={colors.good} />
              <Stat value={view.improving.length} label={tr('Improving')} color={colors.vocab} />
              <Stat value={view.need.length + view.due.length} label={tr('To practice')} color={colors.brand} />
            </View>
            {view.events.length ? (
              <>
                <SectionTitle>{tr('Recent achievements')}</SectionTitle>
                <Card style={{ gap: 12 }}>
                  {view.events.map((e, i) => (
                    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Ionicons name={e.icon} size={20} color={e.color} />
                      <View style={{ flex: 1 }}>
                        <T w="medium" size={14} content>{e.text}</T>
                        <T size={12} color={colors.inkFaint}>{fmtDate(e.at)}</T>
                      </View>
                    </View>
                  ))}
                </Card>
              </>
            ) : null}
            {list(tr('Review due'), view.due)}
            {list(tr('Skills I need to practice'), view.need)}
            {list(tr("Skills I'm improving"), view.improving)}
            {list(tr("Skills I've learned"), view.learned)}
          </>
        )}
        <Button label={tr('Mastered paragraphs')} icon="library" variant="secondary" onPress={() => router.push('/library')} style={{ marginTop: 22 }} />
      </ScrollView>
    </Screen>
  );
}

function Stat({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={styles.stat}>
      <T w="bold" size={24} color={color}>{value}</T>
      <T size={12} color={colors.inkSoft} style={{ textAlign: 'center' }}>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.lg, paddingVertical: 14, paddingHorizontal: 6 },
});
