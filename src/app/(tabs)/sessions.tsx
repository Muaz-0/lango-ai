import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Button, Screen, T, fmtDate, fmtTime } from '@/components/ui';
import { useStore } from '@/lib/store';
import { mistakeTotal } from '@/lib/analysis';
import { confirm } from '@/lib/share';
import { colors, CONTEXTS, radius, shadow } from '@/lib/theme';

export default function Sessions() {
  const router = useRouter();
  const { sessions, removeSession } = useStore();

  return (
    <Screen>
      <FlatList
        data={sessions}
        keyExtractor={(s) => s.id}
        contentContainerStyle={{ padding: 20, paddingBottom: 40, flexGrow: 1 }}
        ListHeaderComponent={
          <View style={{ marginBottom: 16 }}>
            <T w="bold" size={27} style={{ lineHeight: 34 }}>Sessions</T>
            <T size={14} color={colors.inkSoft}>{sessions.length ? `${sessions.length} practice ${sessions.length === 1 ? 'session' : 'sessions'}. Long press to delete.` : 'Your practice history will show up here.'}</T>
          </View>
        }
        ListEmptyComponent={
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 60 }}>
            <View style={styles.emptyIcon}><Ionicons name="mic" size={36} color={colors.brand} /></View>
            <T w="semibold" size={17} style={{ marginTop: 14 }}>No sessions yet</T>
            <T size={14} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>Record 30 seconds of English and get your first score.</T>
            <Button label="Start practicing" icon="mic" onPress={() => router.push('/practice')} style={{ marginTop: 20, alignSelf: 'stretch' }} />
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
              <View style={{ flex: 1, marginLeft: 14 }}>
                <T w="medium" size={15} numberOfLines={2}>{s.transcript}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  <Ionicons name={s.source === 'voice' ? 'mic' : s.source === 'sample' ? 'play-circle' : 'create'} size={13} color={colors.inkFaint} />
                  <T size={12} color={colors.inkFaint}>{fmtDate(s.createdAt)} · {ctx?.label}{s.durationSec ? ` · ${fmtTime(s.durationSec)}` : ''}</T>
                </View>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                  <Mini n={m.fillers} label="fillers" color={colors.filler} bg={colors.fillerSoft} />
                  <Mini n={m.grammar} label="grammar" color={colors.grammar} bg={colors.grammarSoft} />
                  {s.source === 'voice' ? <Mini n={m.pronunciation} label="pron." color={colors.pron} bg={colors.pronSoft} /> : null}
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
  row: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, marginBottom: 12, ...shadow },
  score: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  emptyIcon: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
});
