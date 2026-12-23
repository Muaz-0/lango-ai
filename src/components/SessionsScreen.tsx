// The Records list: every session, newest first. A tap opens one, a long press deletes it.
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { dirIcon, langInText, startSpace } from '@/lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, Screen, T, fmtDate, fmtTime } from '@/components/ui';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { targetName, varietyLabel } from '@/lib/target';
import { mistakeTotal } from '@/lib/analysis';
import { confirm } from '@/lib/share';
import { colors, CONTEXTS, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

export default function SessionsScreen() {
  const router = useRouter();
  const { sessions, removeSession } = useStore();
  const { t } = useT();
  const { target } = usePracticeLanguage();

  return (
    <Screen>
      <FlatList
        data={sessions}
        keyExtractor={(s) => s.id}
        contentContainerStyle={{ padding: 20, paddingBottom: 32, flexGrow: 1, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.back}>
              <Ionicons name={dirIcon('chevron-back')} size={22} color={colors.ink} />
            </Pressable>
            <T w="bold" size={27} style={{ lineHeight: 34 }}>{t('Records')}</T>
            <T size={14} color={colors.inkSoft}>{t('Every session: your recording, transcript, feedback and corrections. Open one to listen again or practice a mistake.')}</T>
            <T size={14} color={colors.inkSoft}>{sessions.length ? t(sessions.length === 1 ? '{n} practice session. Long press to delete.' : '{n} practice sessions. Long press to delete.', { n: sessions.length }) : t('Your practice history will show up here.')}</T>
          </View>
        }
        ListEmptyComponent={
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 60 }}>
            <View style={styles.emptyIcon}><Ionicons name="mic" size={36} color={colors.brand} /></View>
            <T w="semibold" size={17} style={{ marginTop: 14 }}>{t('No sessions yet')}</T>
            <T size={14} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>{t('Record 30 seconds of {language} and get your first score.', { language: langInText(targetName(target)) })}</T>
            <Button label={t('Start practicing')} icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
          </View>
        }
        renderItem={({ item: s }) => {
          const m = mistakeTotal(s.analysis);
          const ctx = CONTEXTS.find((c) => c.key === s.context);
          return (
            <Pressable
              onPress={() => router.push(`/session/${s.id}`)}
              onLongPress={async () => { if (await confirm('Delete this session?', 'This removes it from your history.')) removeSession(s.id); }}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.85 : 1 }]}
            >
              <View style={styles.score}>
                <T w="bold" size={17} color={colors.brand}>{s.analysis.overall.toFixed(1)}</T>
              </View>
              <View style={[{ flex: 1 }, startSpace(14)]}>
                <T w="medium" size={15} numberOfLines={2} content>{s.transcript}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  <Ionicons name={s.source === 'voice' ? 'mic' : s.source === 'talk' ? 'chatbubbles' : s.source === 'sample' ? 'play-circle' : 'create'} size={13} color={colors.inkFaint} />
                  <T size={12} color={colors.inkFaint}>{fmtDate(s.createdAt)} · {s.target && s.target !== 'en' ? `${t(s.target === 'ar' ? varietyLabel(s.variety) : targetName(s.target))} · ` : ''}{ctx ? t(ctx.label) : ''}{s.durationSec ? ` · ${fmtTime(s.durationSec)}` : ''}</T>
                </View>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                  {s.audio ? (
                    <View style={styles.audio}>
                      <Ionicons name="headset" size={11} color={colors.orange} />
                      <T w="semibold" size={11} color={colors.orange}>{t('Audio')}</T>
                    </View>
                  ) : null}
                  <Mini n={m.fillers} label={t('fillers')} color={colors.filler} bg={colors.fillerSoft} />
                  <Mini n={m.grammar} label={t('grammar')} color={colors.grammar} bg={colors.grammarSoft} />
                  {s.source === 'voice' || s.source === 'talk' ? <Mini n={m.pronunciation} label={t('pron.')} color={colors.pron} bg={colors.pronSoft} /> : null}
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}

function Mini({ n, label, color, bg }: { n: number; label: string; color: string; bg: string }) {
  return (
    <View style={{ backgroundColor: bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
      <T w="semibold" size={11} color={color}>{n} {label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', marginBottom: 10, ...shadow },
  row: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, marginBottom: 12, ...shadow },
  audio: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.orangeSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  score: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  emptyIcon: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
});
