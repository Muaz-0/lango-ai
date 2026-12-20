import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Chip, Header, Screen, T, fmtTime } from '@/components/ui';
import { dayKey, ownSessions, useStore } from '@/lib/store';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

const META = {
  fillers: { title: 'Filler Words', desc: 'Words or sounds used to fill pauses in speech', icon: 'chatbox-ellipses', grad: ['#FF9A1F', '#FF6A00'], color: colors.filler, soft: colors.fillerSoft },
  grammar: { title: 'Grammar Errors', desc: 'Grammatical mistakes in your speech', icon: 'document-text', grad: ['#F2453D', '#D7322E'], color: colors.grammar, soft: colors.grammarSoft },
  pronunciation: { title: 'Pronunciation', desc: 'Words that were hard to understand', icon: 'mic-circle', grad: ['#B25BEF', '#8A3BD1'], color: colors.pron, soft: colors.pronSoft },
  vocabulary: { title: 'Word Choice', desc: 'Places where a better word would shine', icon: 'book', grad: ['#3A9BF0', '#1E6FD8'], color: colors.vocab, soft: colors.vocabSoft },
} as const;
type Kind = keyof typeof META;

type Item = { key: string; title: string; count: number; detail?: string; time?: number | null; sessionId?: string };

export default function Mistakes() {
  const { kind: raw } = useLocalSearchParams<{ kind: string }>();
  const kind: Kind = (raw && raw in META ? raw : 'grammar') as Kind;
  const meta = META[kind];
  const router = useRouter();
  const { sessions: all } = useStore();
  const sessions = useMemo(() => ownSessions(all), [all]);
  const { t } = useT();
  const [today] = useState(() => dayKey(Date.now()));
  const hasToday = sessions.some((s) => dayKey(s.createdAt) === today);
  const [picked, setScope] = useState<'today' | 'all' | null>(null);
  const scope = picked ?? (hasToday ? 'today' : 'all');

  const { items, total } = useMemo(() => {
    const pool = scope === 'today' ? sessions.filter((s) => dayKey(s.createdAt) === today) : sessions;
    const map = new Map<string, Item>();
    const add = (key: string, base: Omit<Item, 'count' | 'key'>, n = 1) => {
      const k = key.toLowerCase();
      const cur = map.get(k);
      if (cur) cur.count += n;
      else map.set(k, { key: k, count: n, ...base });
    };
    for (const s of pool) {
      const a = s.analysis;
      if (kind === 'fillers') a.fillers.forEach((f) => add(f.word, { title: f.word }, f.count));
      if (kind === 'grammar') a.grammar.forEach((g) => add(`${g.issue}|${g.quote}`, { title: g.issue, detail: g.quote ? `"${g.quote}"  >  ${g.fix}` : g.fix, time: g.time, sessionId: s.id }));
      if (kind === 'pronunciation') a.pronunciation.forEach((p) => add(p.word, { title: p.word, detail: p.tip, time: p.time, sessionId: s.id }));
      if (kind === 'vocabulary') a.vocabulary.forEach((v) => add(v.quote, { title: v.quote, detail: t('Try: {better}', { better: v.better }), time: v.time, sessionId: s.id }));
    }
    const items = [...map.values()].sort((a, b) => b.count - a.count);
    return { items, total: items.reduce((n, i) => n + i.count, 0) };
  }, [sessions, scope, kind, today, t]);

  return (
    <Screen>
      <Header title={t(meta.title)} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <LinearGradient colors={meta.grad as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroIcon}><Ionicons name={meta.icon as any} size={34} color={colors.white} /></View>
          <T w="bold" size={24} color={colors.white} style={{ marginTop: 12 }}>{t(meta.title)}</T>
          <T size={14} color="rgba(255,255,255,0.9)" style={{ textAlign: 'center' }}>{t(meta.desc)}</T>
          <View style={styles.total}>
            <T size={12} color="rgba(255,255,255,0.9)">{t('Total occurrences')}</T>
            <T w="bold" size={34} color={colors.white} style={{ lineHeight: 42 }}>{total}</T>
          </View>
        </LinearGradient>

        {kind === 'grammar' && sessions.some((s) => s.analysis.grammar.some((g) => g.quote && g.fix)) ? (
          <Button label={t('Practice your fixes')} icon="repeat" onPress={() => router.push('/drill')} style={{ marginTop: 16 }} />
        ) : null}

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
          <Chip label={t('Today')} active={scope === 'today'} onPress={() => setScope('today')} color={meta.color} />
          <Chip label={t('All time')} active={scope === 'all'} onPress={() => setScope('all')} color={meta.color} />
        </View>

        <T w="bold" size={18} style={{ marginTop: 18, marginBottom: 12 }}>{t('Top Issues ({n})', { n: items.length })}</T>
        {items.length === 0 ? (
          <View style={{ alignItems: 'center', padding: 24 }}>
            <Ionicons name="sparkles" size={30} color={meta.color} />
            <T w="semibold" size={16} style={{ marginTop: 8 }}>{t('Nothing here yet')}</T>
            <T size={14} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 4 }}>
              {t(sessions.length ? 'Clean so far. Keep practicing to stay that way.' : 'Record your first practice to see your patterns.')}
            </T>
            <Button label={t('Start practicing')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 18, alignSelf: 'stretch' }} />
          </View>
        ) : (
          items.map((it) => (
            <Pressable
              key={it.key}
              disabled={!it.sessionId}
              onPress={() => it.sessionId && router.push(`/session/${it.sessionId}`)}
              style={({ pressed }) => [styles.item, { opacity: pressed ? 0.85 : 1 }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={[styles.tag, { backgroundColor: meta.soft }]}>
                  <T w="semibold" size={15} color={meta.color}>{it.title}</T>
                </View>
                <View style={[styles.badge, { backgroundColor: meta.soft }]}>
                  <T w="bold" size={13} color={meta.color}>{it.count}x</T>
                </View>
              </View>
              {it.detail ? (
                <T size={13} color={colors.inkSoft} style={{ marginTop: 8 }}>
                  {it.time != null ? `[${fmtTime(it.time)}] ` : ''}{it.detail}
                </T>
              ) : null}
            </Pressable>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: 24, alignItems: 'center' },
  heroIcon: { width: 76, height: 76, borderRadius: 38, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
  total: { marginTop: 16, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 18, paddingHorizontal: 30, paddingVertical: 10, alignItems: 'center' },
  item: { backgroundColor: colors.card, borderRadius: radius.md, padding: 14, marginBottom: 10, ...shadow },
  tag: { flex: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  badge: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
});
