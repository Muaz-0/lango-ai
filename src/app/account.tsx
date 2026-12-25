// Optional account. Lango works without one; signing up keeps practice history across devices.
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useStore } from '@/lib/store';
import { Button, Card, Header, Screen, T, fmtDate, inputText, tap } from '@/components/ui';
import { deleteAccount, signIn, signOut, useAccount, useSyncNow } from '@/lib/account';
import { FriendlyError } from '@/lib/api';
import { colors, radius } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { usePlan } from '@/lib/planState';

export default function AccountScreen() {
  const router = useRouter();
  const { account, syncing, error } = useAccount();
  const syncNow = useSyncNow();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { profile } = useStore();
  const [mode, setModeInit] = useState<'signup' | 'login'>(from === 'welcome' ? 'login' : 'signup');
  // Signing in on a new device: once the account's profile arrives, go straight to the app.
  useEffect(() => {
    if (from === 'welcome' && account && profile) router.replace('/home');
  }, [from, account, profile, router]);
  // Came here from the Lango Pro page to make an account: go back there once signed in.
  useEffect(() => {
    if (from === 'pro' && account) { if (router.canGoBack()) router.back(); else router.replace('/pro'); }
  }, [from, account, router]);
  const { plan } = usePlan();
  const setMode = setModeInit;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function submit() {
    if (busy) return;
    setMsg('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setMsg(tr('Please enter a valid email address.'));
    if (password.length < 8) return setMsg(tr('Use a password of at least 8 characters.'));
    setBusy(true);
    try {
      await signIn(mode, email.trim(), password);
      tap('success');
      setPassword('');
    } catch (e) {
      setMsg(e instanceof FriendlyError ? e.message : tr('Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  const confirm = (title: string, message: string, action: string): Promise<boolean> =>
    Platform.OS === 'web'
      ? Promise.resolve(window.confirm(`${title}\n\n${message}`))
      : new Promise((resolve) => Alert.alert(title, message, [{ text: tr('Cancel'), style: 'cancel', onPress: () => resolve(false) }, { text: action, style: 'destructive', onPress: () => resolve(true) }]));

  async function remove() {
    if (!(await confirm(tr('Delete your account?'), plan.server?.pro ? tr('This deletes your account and the copy of your history stored with it, and ends your Lango Pro subscription now. This device keeps its own history. This cannot be undone.') : tr('This deletes your account and the copy of your history stored with it. This device keeps its own history. This cannot be undone.'), tr('Delete account')))) return;
    try {
      await deleteAccount();
      setMsg(tr('Your account was deleted. Your history is still on this device.'));
    } catch (e) {
      setMsg(e instanceof FriendlyError ? e.message : tr('Something went wrong. Please try again.'));
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={tr('Account')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {account ? (
            <>
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={styles.avatar}><Ionicons name="person" size={22} color={colors.brand} /></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T w="semibold" size={15} numberOfLines={1}>{account.email}</T>
                  <T size={12} color={colors.inkSoft}>
                    {syncing ? tr('Syncing...') : account.syncedAt ? tr('Last synced {date}', { date: fmtDate(account.syncedAt) }) : tr('Not synced yet')}
                  </T>
                </View>
              </Card>
              <T size={13} color={colors.inkSoft} style={{ marginTop: 12, lineHeight: 20 }}>
                {tr('Your sessions, corrections and mastered paragraphs sync to this account. Recordings stay on the device that made them.')}
              </T>
              {error ? <T size={13} color={colors.grammar} style={{ marginTop: 8 }}>{tr(error)}</T> : null}
              <Button label={tr('Sync now')} icon="sync" loading={syncing} onPress={async () => { tap(); const ok = await syncNow(); setMsg(ok ? tr('Up to date.') : ''); }} style={{ marginTop: 16 }} />
              <Button label={tr('Sign out')} icon="log-out-outline" variant="secondary" onPress={async () => { tap(); await signOut(); setMsg(tr('Signed out. Your history stays on this device.')); }} style={{ marginTop: 10 }} />
              <Pressable onPress={remove} style={{ marginTop: 18, alignSelf: 'center', padding: 8 }} accessibilityRole="button">
                <T w="semibold" size={13} color={colors.grammar}>{tr('Delete account')}</T>
              </Pressable>
            </>
          ) : (
            <>
              <T w="bold" size={22}>{mode === 'signup' ? tr('Save your progress') : tr('Welcome back')}</T>
              <T size={14} color={colors.inkSoft} style={{ marginTop: 6, lineHeight: 21 }}>
                {tr('An account is optional. With one, your practice history and mastered paragraphs follow you to your other devices. Everything already on this device is kept and added to your account.')}
              </T>

              <View style={styles.tabs}>
                {(['signup', 'login'] as const).map((m) => (
                  <Pressable key={m} onPress={() => { tap(); setMode(m); setMsg(''); }} style={[styles.tab, mode === m && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: mode === m }}>
                    <T w="semibold" size={14} color={mode === m ? colors.white : colors.inkSoft}>{m === 'signup' ? tr('Create account') : tr('Sign in')}</T>
                  </Pressable>
                ))}
              </View>

              <T w="semibold" size={13} color={colors.inkSoft} style={{ marginTop: 18 }}>{tr('Email')}</T>
              <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" textContentType="emailAddress" placeholder="you@example.com" placeholderTextColor={colors.inkFaint} style={[styles.input, inputText(email, 'you@example.com')]} />
              <T w="semibold" size={13} color={colors.inkSoft} style={{ marginTop: 12 }}>{tr('Password')}</T>
              <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} textContentType={mode === 'signup' ? 'newPassword' : 'password'} placeholder={tr('At least 8 characters')} placeholderTextColor={colors.inkFaint} style={[styles.input, inputText(password, tr('At least 8 characters'))]} onSubmitEditing={submit} />

              <Button label={mode === 'signup' ? tr('Create account') : tr('Sign in')} icon={mode === 'signup' ? 'person-add' : 'log-in-outline'} loading={busy} onPress={submit} style={{ marginTop: 18 }} />
              <T size={12} color={colors.inkFaint} style={{ marginTop: 12, lineHeight: 18 }}>
                {tr('We store your email, a scrambled form of your password, and your practice results. Recordings are never uploaded. You can delete the account at any time.')}
              </T>
            </>
          )}
          {msg ? <T size={13} color={msg === tr('Up to date.') ? colors.good : colors.grammar} style={{ marginTop: 12 }}>{msg}</T> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', gap: 8, marginTop: 18, backgroundColor: colors.cardMuted, borderRadius: radius.md, padding: 4 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.sm },
  tabOn: { backgroundColor: colors.brand },
  input: { marginTop: 6, backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: colors.ink },
});
