// "That sounded like French, but you are practicing English": the same card for a recording and for
// typed text, so a take or a text in another language is never scored as the wrong one without asking.
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Card, Chip, T } from './ui';
import { isTarget, targetName, type Target } from '@/lib/target';
import { langInText } from '@/lib/i18n';
import { colors } from '@/lib/theme';
import { useT } from '@/lib/useT';

export function LanguageMismatch({ heard, as, typed = false, onSwitch, onKeep }: {
  /** What was detected: one of the practice languages, or something else. */
  heard: Target | 'other';
  /** The language being practiced. */
  as: Target;
  /** Typed text ("looks like") instead of a recording ("sounded like"). */
  typed?: boolean;
  onSwitch: (heard: Target) => void;
  onKeep: () => void;
}) {
  const { t } = useT();
  const vars = { heard: isTarget(heard) ? langInText(targetName(heard)) : '', language: langInText(targetName(as)) };
  const message = isTarget(heard)
    ? t(typed ? 'That looks like {heard}, but you are practicing {language}.' : 'That sounded like {heard}, but you are practicing {language}.', vars)
    : t(typed ? 'That does not look like {language}. Check the language to practice above, then try again.' : 'That did not sound like {language}. Check the language to practice above, then try again.', vars);
  return (
    <Card style={{ borderWidth: 1.5, borderColor: colors.grammarSoft, marginBottom: 16 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }} accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Ionicons name="language" size={22} color={colors.grammar} />
        <T size={14} style={{ flex: 1 }}>{message}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
        {isTarget(heard) ? (
          <Chip label={t('Practice {language}', { language: vars.heard })} icon="swap-horizontal" active onPress={() => onSwitch(heard)} />
        ) : null}
        <Chip label={t('Keep {language}', { language: vars.language })} icon="checkmark" onPress={onKeep} />
      </View>
    </Card>
  );
}
