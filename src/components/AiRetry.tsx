// Shown on a result that only got the quick on-device check because the full AI coaching failed.
// It says what went wrong (with a reference for support) and runs the full coaching again.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, T } from '@/components/ui';
import { FriendlyError } from '@/lib/api';
import { reanalyze } from '@/lib/pipeline';
import { getNative } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import type { Session } from '@/lib/types';
import { useT } from '@/lib/useT';

export function AiRetry({ session }: { session: Session }) {
  const { t } = useT();
  const { updateSession } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; ref?: string } | null>(null);
  const shown = error || session.aiError;

  async function again() {
    setBusy(true);
    setError(null);
    try {
      const analysis = await reanalyze(session);
      // The new explanations are written in the learner's native language: remember that, so they are not asked for again.
      await updateSession(session.id, { analysis, aiError: null, ...(analysis.engine === 'ai' ? { explainedIn: getNative() } : null) });
    } catch (e) {
      setError(e instanceof FriendlyError ? { message: e.message, ref: e.ref } : { message: t('Something went wrong. Please try again.') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.note}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Ionicons name="cloud-offline-outline" size={16} color={colors.inkSoft} />
        <T size={12} color={colors.inkSoft} style={{ flex: 1 }}>
          {session.aiError ? t('This is a quick on-device check. The full AI coaching did not finish: {reason}', { reason: shown?.message || '' }) : t('Quick on-device check. Connect to the internet for full AI coaching.')}
        </T>
      </View>
      {shown?.ref ? <T size={10} color={colors.inkSoft} style={{ marginTop: 4, opacity: 0.8 }}>{t('Ref')} {shown.ref}</T> : null}
      {session.source !== 'sample' ? <Button label={t('Get full AI coaching')} icon="refresh" variant="secondary" loading={busy} onPress={again} style={{ marginTop: 10 }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { backgroundColor: colors.cardMuted, padding: 10, borderRadius: 12, marginTop: 12 },
});
