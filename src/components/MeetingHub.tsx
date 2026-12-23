// Practice your meeting: a dark room with the meetings that can be rehearsed. Picking one opens the
// conversation screen, where an AI coach plays the other person. Nothing is called and no microphone opens
// here: the meeting starts with "Join the meeting" on the next screen.
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, tap } from './ui';
import { MEETINGS } from '@/lib/meetings';
import { colors, radius } from '@/lib/theme';
import { dirIcon } from '@/lib/i18n';
import { useT } from '@/lib/useT';

const FACES = ['#EC2D5E', '#1E88E5', '#22B55E', '#F5A623'];

export default function MeetingHub() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <LinearGradient colors={['#0E1020', '#1B1F3D']} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, width: '100%', maxWidth: 720, alignSelf: 'center' }} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => { tap(); if (router.canGoBack()) router.back(); else router.replace('/learn'); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Back')} style={styles.back}>
          <Ionicons name={dirIcon('chevron-back')} size={22} color={colors.white} />
        </Pressable>
        {/* The table: who is in the room. A picture of the idea, not real people. */}
        <View style={styles.room}>
          {FACES.map((c, k) => (
            <View key={c} style={[styles.seat, { backgroundColor: c }]}><Ionicons name="person" size={20} color={colors.white} /></View>
          ))}
          <View style={[styles.seat, styles.you]}><T w="bold" size={11} color={colors.white}>{t('You')}</T></View>
        </View>
        <T w="extrabold" size={28} color={colors.white} style={{ marginTop: 18, lineHeight: 36 }} accessibilityRole="header">{t('Practice your meeting')}</T>
        <T size={15} color="rgba(255,255,255,0.78)" style={{ marginTop: 6, lineHeight: 22 }}>
          {t('Pick the meeting you have coming up. An AI coach plays the other person, and you say your part out loud before the real one.')}
        </T>
        <View style={{ marginTop: 18, gap: 10 }}>
          {MEETINGS.map((m) => (
            <Pressable
              key={m.key}
              onPress={() => { tap(); router.dismissTo({ pathname: '/talk', params: { scene: m.key, pick: String(Date.now()) } }); }}
              accessibilityRole="button"
              accessibilityLabel={t(m.title)}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.85 : 1 }]}
            >
              <View style={styles.icon}><Ionicons name={m.icon as keyof typeof Ionicons.glyphMap} size={20} color={colors.white} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="bold" size={16} color={colors.white}>{t(m.title)}</T>
                <T size={13} color="rgba(255,255,255,0.72)" style={{ marginTop: 2 }}>{t(m.you)}</T>
              </View>
              <Ionicons name={dirIcon('chevron-forward')} size={18} color="rgba(255,255,255,0.7)" />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  room: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 18, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: radius.lg, padding: 16 },
  seat: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  you: { backgroundColor: 'transparent', borderWidth: 2, borderColor: colors.brand, borderStyle: 'dashed' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: radius.lg, padding: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(236,45,94,0.9)', alignItems: 'center', justifyContent: 'center' },
});
