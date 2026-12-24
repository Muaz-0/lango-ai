// One line on a result when voice recognition was on for that recording: whether the learner's voice was
// found, and what was left out. It never claims more than the service answered.
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T } from '@/components/ui';
import { colors, radius } from '@/lib/theme';
import { useT } from '@/lib/useT';
import type { VoiceNote } from '@/lib/voiceId';

export function VoiceNoteLine({ note }: { note: VoiceNote }) {
  const { t } = useT();
  const mine = note.state === 'mine';
  const text = note.state === 'unavailable'
    ? t('Voice recognition did not answer for this recording, so everything in it was coached.')
    : mine
    ? note.left > 0
      ? t('{n} voices were heard. Only yours was coached: {left} words from other voices were left out.', { n: note.voices, left: note.left })
      : note.voices > 1
        ? t('{n} voices were heard, and yours was recognised. Nothing had to be left out.', { n: note.voices })
        : t('Voice recognition: this is your voice.')
    : note.voices > 1
      ? t('{n} voices were heard, and Lango was not sure which one is yours. The whole recording was coached.', { n: note.voices })
      : t('Lango was not sure this is your voice, so nothing was left out.');
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 16, backgroundColor: mine ? colors.goodSoft : colors.fillerSoft, borderRadius: radius.sm, padding: 12 }}>
      <Ionicons name={mine ? 'finger-print' : 'help-circle-outline'} size={18} color={mine ? colors.good : colors.filler} style={{ marginTop: 1 }} />
      <T size={13} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}
