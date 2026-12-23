// Practice your meeting: a dark room. First the learner's own scenario (a conversation they describe, saved
// ones under it), then ready-made meetings, then the presentation practice. Picking one opens the
// conversation screen, where an AI plays the other person. Nothing is called and no microphone opens
// here: the meeting starts with "Join the meeting" on the next screen.
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, tap } from './ui';
import { MEETINGS } from '@/lib/meetings';
import { initial, liveScenarios, removeScenario } from '@/lib/scenarios';
import { useStore } from '@/lib/store';
import { useMemo, useState } from 'react';
import { colors, radius } from '@/lib/theme';
import { dirIcon } from '@/lib/i18n';
import { useT } from '@/lib/useT';

const FACES = ['#EC2D5E', '#1E88E5', '#22B55E', '#F5A623'];

export default function MeetingHub() {
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile, patchProfile } = useStore();
  const mine = useMemo(() => liveScenarios(profile?.scenarios), [profile?.scenarios]);
  const [asking, setAsking] = useState<string | null>(null);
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
          {t('Rehearse the conversation you have coming up. An AI plays the other person, and you say your part out loud before the real one.')}
        </T>

        {/* The main way: the learner's own conversation, described in a chat. */}
        <Pressable onPress={() => { tap(); router.push('/scenario'); }} accessibilityRole="button" accessibilityLabel={t('Create your own scenario')} style={({ pressed }) => [styles.own, { opacity: pressed ? 0.9 : 1 }]}>
          <View style={styles.ownIcon}><Ionicons name="sparkles" size={22} color={colors.brand} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={17} color={colors.white}>{t('Create your own scenario')}</T>
            <T size={13} color="rgba(255,255,255,0.9)" style={{ marginTop: 2 }}>{t('Tell Lango who you will talk to and what about. The AI becomes that person.')}</T>
          </View>
          <Ionicons name={dirIcon('chevron-forward')} size={20} color={colors.white} />
        </Pressable>

        {mine.length ? (
          <>
            <T w="semibold" size={12} color="rgba(255,255,255,0.6)" style={styles.label}>{t('YOUR SCENARIOS')}</T>
            <View style={{ gap: 10 }}>
              {mine.map((s) => (
                asking === s.id ? (
                  // Delete asks once more in the row's own place, so a slip of the thumb removes nothing.
                  <View key={s.id} style={styles.row}>
                    <T w="semibold" size={15} color={colors.white} style={{ flex: 1, minWidth: 0 }}>{t('Delete this scenario?')}</T>
                    <Pressable onPress={() => { tap(); setAsking(null); patchProfile((p) => ({ scenarios: removeScenario(p.scenarios, s.id, Date.now()) })); }} accessibilityRole="button" style={styles.del}>
                      <T w="semibold" size={13} color={colors.white}>{t('Delete')}</T>
                    </Pressable>
                    <Pressable onPress={() => { tap(); setAsking(null); }} accessibilityRole="button" accessibilityLabel={t('Cancel')} style={styles.tool}>
                      <Ionicons name="close" size={20} color="rgba(255,255,255,0.8)" />
                    </Pressable>
                  </View>
                ) : (
                  <View key={s.id} style={styles.row}>
                    <Pressable
                      onPress={() => { tap(); router.dismissTo({ pathname: '/talk', params: { scene: 'custom', sid: s.id, pick: String(Date.now()) } }); }}
                      accessibilityRole="button" accessibilityLabel={s.title}
                      style={({ pressed }) => ({ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.85 : 1 })}
                    >
                      <View style={[styles.icon, { backgroundColor: 'rgba(255,255,255,0.14)' }]}><T w="bold" size={17} color={colors.white} content>{initial(s.name || s.role)}</T></View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <T w="bold" size={16} color={colors.white} numberOfLines={2} content>{s.title || s.topic}</T>
                        <T size={13} color="rgba(255,255,255,0.72)" numberOfLines={1} style={{ marginTop: 2 }} content>{[s.name, s.role].filter(Boolean).join(' · ')}</T>
                      </View>
                    </Pressable>
                    {/* One above the other, so the title keeps its room on a narrow phone. */}
                    <View>
                      <Pressable onPress={() => { tap(); router.push({ pathname: '/scenario', params: { id: s.id } }); }} accessibilityRole="button" accessibilityLabel={t('Edit')} style={styles.tool}>
                        <Ionicons name="create-outline" size={19} color="rgba(255,255,255,0.8)" />
                      </Pressable>
                      <Pressable onPress={() => { tap(); setAsking(s.id); }} accessibilityRole="button" accessibilityLabel={t('Delete')} style={styles.tool}>
                        <Ionicons name="trash-outline" size={18} color="rgba(255,255,255,0.8)" />
                      </Pressable>
                    </View>
                  </View>
                )
              ))}
            </View>
          </>
        ) : null}

        <T w="semibold" size={12} color="rgba(255,255,255,0.6)" style={styles.label}>{t('OR PICK A READY ONE')}</T>
        <View style={{ gap: 10 }}>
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
          <Pressable onPress={() => { tap(); router.push('/present'); }} accessibilityRole="button" accessibilityLabel={t('Practice your presentation')} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.85 : 1 }]}>
            <View style={[styles.icon, { backgroundColor: colors.accent }]}><Ionicons name="easel" size={20} color={colors.white} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="bold" size={16} color={colors.white}>{t('Practice your presentation')}</T>
              <T size={13} color="rgba(255,255,255,0.72)" style={{ marginTop: 2 }}>{t('Present with more confidence.')}</T>
            </View>
            <Ionicons name={dirIcon('chevron-forward')} size={18} color="rgba(255,255,255,0.7)" />
          </Pressable>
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
  own: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18, backgroundColor: colors.brand, borderRadius: radius.xl, padding: 18, minHeight: 92 },
  ownIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  label: { marginTop: 22, marginBottom: 10, letterSpacing: 0.6 },
  tool: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  del: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.grammar, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(236,45,94,0.9)', alignItems: 'center', justifyContent: 'center' },
});
