// "Your next practice": exercises picked from the learner's own results (see insights.ts).
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Card, T, tap } from './ui';
import { nextPractice, type Rec } from '@/lib/insights';
import { useStore } from '@/lib/store';
import { colors, CONTEXTS } from '@/lib/theme';
import { dirIcon, tr } from '@/lib/i18n';

const SKILL: Record<string, string> = { grammar: 'grammar', vocabulary: 'vocabulary', fluency: 'fluency', clarity: 'clarity' };

/** Translates a recommendation, filling in its numbers and names. */
export function recText(r: Rec) {
  const vars: Record<string, string | number> = { ...r.vars };
  if (typeof vars.skill === 'string') vars.skill = tr(SKILL[vars.skill] || vars.skill);
  if (typeof vars.context === 'string') vars.context = tr(CONTEXTS.find((c) => c.key === vars.context)?.label || 'Casual').toLowerCase();
  return { title: tr(r.title, vars), why: tr(r.why, vars) };
}

export function NextPractice({ title }: { title?: string }) {
  const { sessions, mastery } = useStore();
  const router = useRouter();
  const recs = useMemo(() => nextPractice(sessions, mastery), [sessions, mastery]);
  if (!recs.length) return null;
  return (
    <Card style={{ marginTop: 16, backgroundColor: colors.brandSoft }}>
      <T w="bold" size={13} color={colors.brand}>{title || tr('YOUR NEXT PRACTICE')}</T>
      {recs.map((r, i) => {
        const txt = recText(r);
        return (
          <Pressable
            key={i}
            onPress={() => { tap(); router.push(r.route as any); }}
            style={({ pressed }) => [styles.row, i > 0 && styles.line, { opacity: pressed ? 0.7 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel={`${txt.title}. ${txt.why}`}
          >
            <View style={styles.icon}><Ionicons name={r.icon as any} size={18} color={colors.brand} /></View>
            <View style={{ flex: 1 }}>
              <T w="semibold" size={14}>{txt.title}</T>
              <T size={13} color={colors.inkSoft}>{txt.why}</T>
            </View>
            <Ionicons name={dirIcon('chevron-forward')} size={18} color={colors.inkFaint} />
          </Pressable>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  line: { borderTopWidth: 1, borderTopColor: 'rgba(236,45,94,0.15)' },
  icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
});
