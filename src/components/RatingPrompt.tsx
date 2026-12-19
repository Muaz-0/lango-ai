import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { Button, T, inputText, tap } from '@/components/ui';
import { FriendlyError, sendFeedback } from '@/lib/api';
import { ownSessions, useStore } from '@/lib/store';
import { colors, fonts, radius, shadow } from '@/lib/theme';
import { useT } from '@/lib/useT';

const STARS = [1, 2, 3, 4, 5];

/** Ask only once the learner has really used Lango: this many finished sessions or conversations. */
export const RATING_AFTER = 5;

/**
 * Shows the rating prompt once, a few seconds after `trigger` turns on (a fresh result), but only
 * when the learner has finished at least RATING_AFTER sessions of their own. Samples do not count.
 */
export function useRatingPrompt(trigger: unknown) {
  const { profile, sessions, patchProfile } = useStore();
  const [visible, setVisible] = useState(false);
  // Only on the screen the learner is looking at, never over a page they moved on to.
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  const due = focused && Boolean(trigger) && Boolean(profile) && !profile?.ratingAsked && ownSessions(sessions).length >= RATING_AFTER;
  useEffect(() => {
    if (!due) return;
    const timer = setTimeout(() => {
      setVisible(true);
      patchProfile({ ratingAsked: Date.now() });
    }, 4000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, trigger]);
  return { visible, close: () => setVisible(false) };
}

/**
 * Asks once, after a few finished sessions, how Lango feels. The rating goes to our team
 * through the feedback endpoint, not to an app store.
 */
export function RatingPrompt({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, lang } = useT();
  const { profile, sessions } = useStore();
  const [stars, setStars] = useState(0);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!stars || sending) return;
    setSending(true);
    setError('');
    try {
      await sendFeedback({
        kind: 'rating',
        rating: stars,
        message: note.trim(),
        email: '',
        name: profile?.name || '',
        platform: Platform.OS,
        version: Constants.expoConfig?.version || '',
        sessions: ownSessions(sessions).length,
        lang,
      });
      tap('success');
      setSent(true);
      setTimeout(onClose, 1600);
    } catch (e) {
      setError(e instanceof FriendlyError ? e.message : t('Could not send it. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('Close')} />
        <View style={styles.card} accessibilityViewIsModal>
          <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel={t('Close')}>
            <Ionicons name="close" size={22} color={colors.inkSoft} />
          </Pressable>

          {sent ? (
            <View style={{ alignItems: 'center', paddingVertical: 18 }}>
              <View style={styles.doneIcon}><Ionicons name="heart" size={30} color={colors.white} /></View>
              <T w="bold" size={19} style={{ marginTop: 14, textAlign: 'center' }}>{t('Thank you!')}</T>
              <T size={14} color={colors.inkSoft} style={{ marginTop: 4, textAlign: 'center' }}>{t('This helps us make Lango better.')}</T>
            </View>
          ) : (
            <>
              <T w="bold" size={19} style={{ textAlign: 'center', marginTop: 6, paddingHorizontal: 24 }}>{t('How is Lango working for you?')}</T>
              <T size={14} color={colors.inkSoft} style={{ textAlign: 'center', marginTop: 6 }}>
                {t('Help us improve Lango. Your rating goes only to our small team.')}
              </T>

              <View style={styles.stars}>
                {STARS.map((n) => (
                  <Pressable
                    key={n}
                    onPress={() => { tap(); setStars(n); }}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityState={{ selected: stars === n }}
                    accessibilityLabel={t(n === 1 ? '1 star' : '{n} stars', { n })}
                  >
                    <Ionicons name={n <= stars ? 'star' : 'star-outline'} size={38} color={n <= stars ? '#F5A623' : colors.inkFaint} />
                  </Pressable>
                ))}
              </View>

              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder={t('What should we improve? (optional)')}
                placeholderTextColor={colors.inkFaint}
                multiline
                maxLength={1000}
                style={[styles.input, inputText(note, t('What should we improve? (optional)'))]}
              />

              {error ? <T size={13} color={colors.grammar} style={{ marginTop: 10 }}>{error}</T> : null}

              <Button label={t(sending ? 'Sending...' : 'Send')} icon="send" loading={sending} disabled={!stars || sending} onPress={submit} style={{ marginTop: 16 }} />
              <Pressable onPress={onClose} style={{ alignSelf: 'center', padding: 10, marginTop: 4 }} accessibilityRole="button">
                <T w="semibold" size={14} color={colors.inkFaint}>{t('Not now')}</T>
              </Pressable>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(20,22,40,0.45)', alignItems: 'center', justifyContent: 'center', padding: 22 },
  card: { width: '100%', maxWidth: 420, backgroundColor: colors.card, borderRadius: radius.lg, padding: 22, ...shadow },
  close: { position: 'absolute', top: 12, end: 12, zIndex: 2, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  stars: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 18, direction: 'ltr' },
  input: { marginTop: 18, minHeight: 84, backgroundColor: colors.bg, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, padding: 12, fontSize: 15, lineHeight: 21, fontFamily: fonts.regular, color: colors.ink, textAlignVertical: 'top' },
  doneIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
