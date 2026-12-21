import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Card, Collapse, Screen, SectionTitle, T, tap } from '@/components/ui';
import { ownSessions, useStats, useStore } from '@/lib/store';
import { colors, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';
import { NextPractice } from '@/components/NextPractice';
import { CoachPlan } from '@/components/CoachPlan';
import { dayLetter, dirIcon } from '@/lib/i18n';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Home() {
  const router = useRouter();
  const { profile, sessions: all } = useStore();
  const sessions = ownSessions(all);
  const st = useStats();
  const { t } = useT();
  const maxWeek = Math.max(1, ...st.week.map((d) => d.words));
  const fixes = sessions.reduce((n, s) => n + s.analysis.grammar.filter((g) => g.quote && g.fix).length, 0);

  const rows = [
    { kind: 'fillers', label: t('Filler Words'), icon: 'chatbox-ellipses', color: colors.filler, bg: colors.fillerSoft, value: st.today.mistakes.fillers },
    { kind: 'grammar', label: t('Grammar'), icon: 'document-text', color: colors.grammar, bg: colors.grammarSoft, value: st.today.mistakes.grammar },
    { kind: 'pronunciation', label: t('Pronunciation'), icon: 'mic-circle', color: colors.pron, bg: colors.pronSoft, value: st.today.mistakes.pronunciation },
  ] as const;

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T size={14} color={colors.inkSoft}>{t(greeting())}</T>
            <T w="bold" size={27} numberOfLines={1} style={{ lineHeight: 34 }}>{profile?.name || t('there')}</T>
          </View>
          <View style={styles.streak} accessibilityLabel={t('{n} day streak', { n: st.streak })}>
            <Ionicons name="flame" size={18} color={st.streak ? colors.filler : colors.inkFaint} />
            <T w="bold" size={15} color={st.streak ? colors.ink : colors.inkFaint}>{st.streak}</T>
          </View>
        </View>

        <Pressable onPress={() => router.push('/practice')} accessibilityRole="button" accessibilityLabel={t('Start a practice session')}>
          <LinearGradient colors={[colors.violet1, colors.violet2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
            <View style={{ flex: 1 }}>
              <T size={14} color="rgba(255,255,255,0.85)">{t('Words spoken today')}</T>
              <T w="bold" size={46} color={colors.white} style={{ lineHeight: 56 }}>{st.today.words}</T>
              <T size={14} color="rgba(255,255,255,0.8)">{t(st.today.sessions === 1 ? '{n} session' : '{n} sessions', { n: st.today.sessions })}</T>
              <View style={styles.pill}>
                <T w="medium" size={13} color={colors.white}>
                  {st.today.sessions ? t('Avg Score: {avg}/10', { avg: st.today.avg }) : t('Tap to start practicing')}
                </T>
              </View>
            </View>
            <View style={styles.wave}><Ionicons name="mic" size={32} color={colors.white} /></View>
          </LinearGradient>
        </Pressable>

        {sessions.length === 0 ? (
          <Pressable onPress={() => { tap(); router.push('/demo'); }} style={({ pressed }) => [styles.sampleCard, { opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button" accessibilityLabel={t('See a sample analysis')}>
            <View style={styles.sampleIcon}><Ionicons name="play" size={22} color={colors.white} /></View>
            <View style={{ flex: 1 }}>
              <T w="semibold" size={16}>{t('New here? See a sample analysis')}</T>
              <T size={13} color={colors.inkSoft}>{t('A real job interview answer, coached in seconds.')}</T>
            </View>
            <Ionicons name={dirIcon('chevron-forward')} size={20} color={colors.inkFaint} />
          </Pressable>
        ) : null}

        <SectionTitle>{t("Today's Mistakes")}</SectionTitle>
        <View style={styles.counts}>
          {rows.map((r) => (
            <Pressable
              key={r.kind}
              onPress={() => { tap(); router.push(`/mistakes/${r.kind}`); }}
              style={({ pressed }) => [styles.count, { backgroundColor: r.bg, opacity: pressed ? 0.8 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel={`${r.label}, ${r.value}`}
            >
              <Ionicons name={r.icon as any} size={20} color={r.color} />
              <T w="bold" size={22} color={r.color} style={{ lineHeight: 28, marginTop: 2 }}>{r.value}</T>
              <T w="medium" size={12} color={colors.inkSoft} numberOfLines={2} style={{ textAlign: 'center', lineHeight: 15 }}>{r.label}</T>
            </Pressable>
          ))}
        </View>
        {fixes > 0 ? (
          <Pressable onPress={() => { tap(); router.push('/drill'); }} style={({ pressed }) => [styles.drill, { marginTop: 12 }, { opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button" accessibilityLabel={t('Practice your fixes')}>
            <View style={styles.drillIcon}><Ionicons name="repeat" size={22} color={colors.white} /></View>
            <View style={{ flex: 1 }}>
              <T w="semibold" size={16}>{t('Practice your fixes')}</T>
              <T size={13} color={colors.inkSoft}>{t('Say your corrected sentences out loud until they stick.')}</T>
            </View>
            <Ionicons name={dirIcon('chevron-forward')} size={20} color={colors.inkFaint} />
          </Pressable>
        ) : null}

        {sessions.length > 0 ? <NextPractice /> : null}
        {sessions.length > 0 ? <CoachPlan /> : null}
        <Card muted style={{ marginTop: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T w="bold" size={17}>{t('This Week')}</T>
            <T size={12} color={colors.inkFaint}>{t('words per day')}</T>
          </View>
          <View style={styles.week}>
            {st.week.map((d, i) => (
              <View key={i} style={{ alignItems: 'center', flex: 1 }}>
                <View style={styles.barTrack}>
                  {d.words > 0 ? (
                    <LinearGradient colors={[colors.violet2, colors.violet1]} style={{ width: '100%', height: `${Math.max(10, (d.words / maxWeek) * 100)}%`, borderRadius: 14 }} />
                  ) : null}
                </View>
                <T w={d.isToday ? 'bold' : 'medium'} size={13} color={d.isToday ? colors.violet1 : colors.inkFaint} style={{ marginTop: 8 }}>{dayLetter(d.day)}</T>
                <T size={11} color={colors.inkFaint}>{d.words || '-'}</T>
              </View>
            ))}
          </View>
        </Card>

        {/* The totals are there when wanted, without making Home longer. */}
        <Collapse title={t('All Time')} icon="stats-chart" summary={t('{n} words', { n: st.all.words })} style={{ marginTop: 16 }}>
          <View style={styles.grid}>
            <Tile icon="pulse" color={colors.vocab} bg={colors.vocabSoft} value={`${st.all.words}`} label={t('Words Spoken')} sub={t('Total')} />
            <Tile icon="time" color={colors.good} bg={colors.goodSoft} value={`${st.all.sessions}`} label={t('Sessions')} sub={t('Completed')} />
            <Tile icon="star" color={colors.gold} bg={colors.goldSoft} value={`${st.all.avg || 0}/10`} label={t('Avg Score')} sub={st.improvement != null ? t('{n} since day one', { n: `${st.improvement >= 0 ? '+' : ''}${st.improvement}` }) : t('Keep going')} />
            <Tile icon="alert-circle" color={colors.grammar} bg={colors.grammarSoft} value={`${st.all.mistakes}`} label={t('Total Mistakes')} sub={t('Spotted and fixable')} />
          </View>
        </Collapse>
      </ScrollView>
    </Screen>
  );
}

function Tile({ icon, color, bg, value, label, sub }: { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string; value: string; label: string; sub: string }) {
  return (
    <View style={[styles.tile, { backgroundColor: bg, borderColor: `${color}22` }]}>
      <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: `${color}22`, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={22} color={color} />
      </View>
      <T w="bold" size={26} style={{ marginTop: 12, lineHeight: 32 }} numberOfLines={1} adjustsFontSizeToFit>{value}</T>
      <T w="medium" size={14} color={colors.inkSoft}>{label}</T>
      <T size={12} color={colors.inkFaint}>{sub}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  counts: { flexDirection: 'row', gap: 10 },
  count: { flex: 1, alignItems: 'center', borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 6, minHeight: 88 },
  drill: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.goodSoft, ...shadow },
  drillIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.good, alignItems: 'center', justifyContent: 'center' },
  sampleCard: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16, padding: 16, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.brandSoft },
  sampleIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.card, paddingHorizontal: 12, height: 38, borderRadius: 19, ...shadow },
  hero: { marginTop: 16, borderRadius: radius.xl, padding: 18, flexDirection: 'row', alignItems: 'center' },
  pill: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, marginTop: 12 },
  wave: { width: 68, height: 68, borderRadius: 34, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row', marginTop: 12, height: 120 },
  barTrack: { width: 26, flex: 1, borderRadius: 14, backgroundColor: '#E6E6EC', justifyContent: 'flex-end', overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { width: '48%', flexGrow: 1, flexBasis: '45%', borderRadius: radius.lg, padding: 16, borderWidth: 1 },
});
