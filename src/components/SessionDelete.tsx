// The two ways to delete on a session's own page: the recording alone (the text stays), or the whole session
// with its transcript, feedback and everything learned from it.
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { T, tap } from '@/components/ui';
import { stopClip } from '@/lib/clips';
import { recordingUsers } from '@/lib/forget';
import { confirm } from '@/lib/share';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { useT } from '@/lib/useT';
import type { Session } from '@/lib/types';

export function SessionDelete({ s }: { s: Session }) {
  const { t } = useT();
  const router = useRouter();
  const { sessions, mastery, removeRecording, removeSession } = useStore();

  const recording = async () => {
    // The library paragraph made from this session plays the same file as its "before": say so first.
    const { library } = recordingUsers({ sessions, mastery }, s.id);
    const message = library
      ? 'The recording is deleted from this device. The transcript and feedback stay. The paragraph you practiced from this session uses the same recording, so its "before" can no longer be played either. This cannot be undone.'
      : 'The recording is deleted from this device. The transcript and feedback stay. This cannot be undone.';
    if (!(await confirm('Delete this recording?', message))) return;
    stopClip();
    removeRecording(s.id);
  };
  const session = async () => {
    if (!(await confirm('Delete this session?', 'The transcript, the feedback and the recording are deleted from this device, and its mistakes leave your learning profile. This cannot be undone.'))) return;
    stopClip();
    if (router.canGoBack()) router.back(); else router.replace('/sessions');
    removeSession(s.id);
  };

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 14 }}>
      {s.audio ? <Link label={t('Delete recording')} icon="mic-off-outline" onPress={recording} /> : null}
      <Link label={t('Delete session')} icon="trash-outline" onPress={session} />
    </View>
  );
}

function Link({ label, icon, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, minHeight: 44 }}>
      <Ionicons name={icon} size={15} color={colors.grammar} />
      <T w="semibold" size={13} color={colors.grammar}>{label}</T>
    </Pressable>
  );
}
