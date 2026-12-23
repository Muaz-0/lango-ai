// The Records list: every session, newest first. A tap opens one, a long press deletes it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { dirIcon, langInText, startSpace } from '@/lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Screen, T, fmtDate, fmtTime } from '@/components/ui';
import { useStore } from '@/lib/store';
import { usePracticeLanguage } from '@/lib/usePractice';
import { targetName, varietyLabel } from '@/lib/target';
import { mistakeTotal } from '@/lib/analysis';
import { countSessions, isSample } from '@/lib/sessionCount';
import { colors, CONTEXTS, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

export default function SessionsScreen() {
  const router = useRouter();
  const { sessions, removeSession } = useStore();
  const { t } = useT();
  const { target } = usePracticeLanguage();

  // Deleting also removes the session's recordings, so it cannot be undone afterwards. Instead the
  // row is hidden for a few seconds with an Undo button, and only then deleted for good.
  const [pendingId, setPendingId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);
  // The latest delete function, so commit() stays the same function and its cleanups run only on leave.
  const removeRef = useRef(removeSession);
  useEffect(() => { removeRef.current = removeSession; }, [removeSession]);
  const commit = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const id = pending.current;
    pending.current = null;
    setPendingId(null);
    if (id) removeRef.current(id);
  }, []);
  const remove = (id: string) => {
    commit();
    pending.current = id;
    setPendingId(id);
    timer.current = setTimeout(commit, 5000);
  };
  const undo = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
    setPendingId(null);
  };
  // Leaving the tab (or closing the app screen) finishes a delete that is waiting.
  useFocusEffect(useCallback(() => () => commit(), [commit]));
  useEffect(() => () => commit(), [commit]);

  const shown = useMemo(() => (pendingId ? sessions.filter((s) => s.id !== pendingId) : sessions), [sessions, pendingId]);
  const count = useMemo(() => countSessions(shown), [shown]);

  return (
    <Screen>
      <FlatList
        data={shown}
        keyExtractor={(s) => s.id}
        contentContainerStyle={{ padding: 20, paddingBottom: pendingId ? 100 : 32, flexGrow: 1, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.back}>
              <Ionicons name={dirIcon('chevron-back')} size={22} color={colors.ink} />
            </Pressable>
            <T w="bold" size={27} style={{ lineHeight: 34 }}>{t('Records')}</T>
            <T size={14} color={colors.inkSoft}>{count.own ? t(count.own === 1 ? '{n} practice session' : '{n} practice sessions', { n: count.own }) : t('Your practice history will show up here.')}</T>
            {count.samples ? <T size={12} color={colors.inkFaint} style={{ marginTop: 2 }}>{t('Samples you opened are listed too, but they are not counted.')}</T> : null}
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
              onLongPress={() => remove(s.id)}
              accessibilityHint={t('Long press to delete')}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.85 : 1 }]}
            >
              <View style={styles.score}>
                <T w="bold" size={17} color={colors.brand}>{s.analysis.overall.toFixed(1)}</T>
              </View>
              <View style={[{ flex: 1 }, startSpace(14)]}>
                <T w="medium" size={15} numberOfLines={2} content>{s.transcript}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  <Ionicons name={s.source === 'voice' ? 'mic' : s.source === 'talk' ? 'chatbubbles' : s.source === 'sample' ? 'play-circle' : 'create'} size={13} color={colors.inkFaint} />
                  {isSample(s) ? <View style={styles.sampleTag}><T w="semibold" size={11} color={colors.accent}>{t('Sample')}</T></View> : null}
                  <T size={12} color={colors.inkFaint}>{fmtDate(s.createdAt)} · {s.target && s.target !== 'en' ? `${t(s.target === 'ar' ? varietyLabel(s.variety) : targetName(s.target))} · ` : ''}{ctx ? t(ctx.label) : ''}{s.durationSec ? ` · ${fmtTime(s.durationSec)}` : ''}</T>
                </View>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                  {s.audio ? (
                    <View style={styles.audio}>
                      <Ionicons name="headset" size={11} color={colors.accent} />
                      <T w="semibold" size={11} color={colors.accent}>{t('Audio')}</T>
                    </View>
                  ) : null}
                  <Mini n={m.fillers} label={t('fillers')} color={colors.filler} bg={colors.fillerSoft} />
                  <Mini n={m.grammar} label={t('grammar')} color={colors.grammar} bg={colors.grammarSoft} />
                  {s.source === 'voice' || s.source === 'talk' ? <Mini n={m.pronunciation} label={t('pron.')} color={colors.pron} bg={colors.pronSoft} /> : null}
                </View>
              </View>
              <Pressable onPress={() => remove(s.id)} hitSlop={6} style={styles.trash} accessibilityRole="button" accessibilityLabel={t('Delete session')}>
                <Ionicons name="trash-outline" size={20} color={colors.inkFaint} />
              </Pressable>
            </Pressable>
          );
        }}
      />
      {pendingId ? (
        <View style={styles.undoBar} accessibilityLiveRegion="polite">
          <T size={14} color={colors.white} style={{ flex: 1 }}>{t('Session deleted')}</T>
          <Pressable onPress={undo} hitSlop={8} style={styles.undoBtn} accessibilityRole="button" accessibilityLabel={t('Undo')}>
            <T w="bold" size={14} color={colors.white}>{t('Undo')}</T>
          </Pressable>
        </View>
      ) : null}
    </Screen>
  );
}

function Mini({ n, label, color, bg }: { n: number; label: string; color: string; bg: string }) {
  return (
    <View style={{ backgroundColor: bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
      <T w="semibold" size={11} color={color === colors.filler ? colors.ink : color}>{n} {label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', marginBottom: 10, ...shadow },
  row: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, marginBottom: 12, ...shadow },
  audio: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.accentSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  score: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  trash: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginEnd: -8 },
  sampleTag: { backgroundColor: 'rgba(106,125,235,0.12)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  undoBar: { position: 'absolute', left: 16, right: 16, bottom: 16, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.ink, borderRadius: radius.md, paddingStart: 16, paddingEnd: 8, minHeight: 52, ...shadow },
  undoBtn: { minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  emptyIcon: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
});
