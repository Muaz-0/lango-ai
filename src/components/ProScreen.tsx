// The Lango Pro page. Says only what is true: what the free plan has, what Pro adds, the price that will
// really be charged, and that paying happens on Stripe's page. Opening the page calls nothing; the server is
// asked only after a tap, or once when the person comes back from the payment page.
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Button, Card, Header, Screen, T, fmtDay, tap } from './ui';
import { proCheckout, proConfirm, proPortal, proRefresh, useAccount } from '@/lib/account';
import { FriendlyError } from '@/lib/api';
import { FREE_RECORDINGS_PER_DAY, TRIAL_DAYS, priceLabel } from '@/lib/plan';
import { usePlan } from '@/lib/planState';
import { colors, radius } from '@/lib/theme';
import { ltr } from '@/lib/i18n';
import { useT } from '@/lib/useT';
import { LIVE_WHERE } from './LiveCoachCard';

const PRO: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string; note?: string }[] = [
  { icon: 'mic', title: 'Record as much as you like', text: 'The free plan has {n} recordings a day.' },
  { icon: 'call', title: 'Rehearsal calls', text: 'Practice an interview or a meeting out loud, as a phone call with an AI partner.' },
  { icon: 'radio', title: 'Live Coach', text: 'It listens to your meetings and work conversations, and turns them into your weekly report.', note: LIVE_WHERE },
];
const FREE = ['{n} recordings a day, with your corrections', 'Practice of your own mistakes, as often as you like', 'Your records and your progress'];

const WHY: Record<string, string> = {
  record: 'You have made your {n} recordings for today. Come back tomorrow, or record without a limit with Pro.',
  call: 'Rehearsal calls are part of Lango Pro. A text rehearsal is free.',
  live: 'The Live Coach is part of Lango Pro.',
};

function leave(url: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.assign(url);
  else Linking.openURL(url).catch(() => {});
}

export function ProScreen() {
  const { t } = useT();
  const router = useRouter();
  const navigation = useNavigation<any>();
  const { paid, from } = useLocalSearchParams<{ paid?: string; from?: string }>();
  const { account, loaded } = useAccount();
  const { plan, level, daysLeft: left, ready, dateKnown } = usePlan();
  // Back from the payment page: the page opens already waiting for the answer (or saying nothing was paid).
  const [busy, setBusy] = useState(() => !!paid && paid !== 'no');
  const [msg, setMsg] = useState<{ text: string; good?: boolean; again?: boolean } | null>(() => (paid === 'no' ? { text: 'No payment was made.' } : null));
  const price = ltr(priceLabel());
  const server = plan.server;

  // Back from the payment page (which a tap here opened): ask once whether the payment went through.
  const asked = useRef(false);
  useEffect(() => {
    if (!paid || asked.current || !loaded) return;
    asked.current = true;
    // The marker leaves the address without the page being opened again, so what is said below stays on screen
    // and a reload does not ask twice.
    const clear = () => navigation.setParams({ paid: undefined });
    if (paid === 'no') { clear(); return; }
    proConfirm(paid)
      .then((ok) => setMsg(ok ? { text: 'Welcome to Lango Pro. Everything is open.', good: true } : { text: 'Your payment is still being confirmed. Check again in a minute.', again: true }))
      .catch((e) => setMsg({ text: e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.', again: true }))
      .finally(() => { setBusy(false); clear(); });
  }, [paid, loaded, navigation]);

  // Coming back from Stripe with the browser's back button can bring this page back as it was left, still
  // waiting. It is not waiting for anything any more.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const shown = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener('pageshow', shown);
    return () => window.removeEventListener('pageshow', shown);
  }, []);

  async function go(what: () => Promise<string>) {
    if (busy) return;
    setMsg(null);
    setBusy(true);
    try {
      leave(await what());
    } catch (e) {
      setMsg({ text: e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.' });
      setBusy(false);
    }
  }

  async function again() {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await proRefresh();
      setMsg(ok ? { text: 'Welcome to Lango Pro. Everything is open.', good: true } : { text: 'Your payment is still being confirmed. Check again in a minute.', again: true });
    } catch (e) {
      setMsg({ text: e instanceof FriendlyError ? e.message : 'Something went wrong. Please try again.', again: true });
    } finally {
      setBusy(false);
    }
  }

  const isPro = level === 'pro';
  const status = isPro
    ? (server?.until && dateKnown ? t(server.renews === false ? 'Lango Pro is on until {date}. It will not renew.' : 'Lango Pro is on. It renews on {date}.', { date: fmtDay(server.until) }) : t('Lango Pro is on.'))
    : level === 'trial'
      ? (left === 1 ? t('Your last free day. Everything is open today.') : t('{n} free days left. Everything is open until then.', { n: left }))
      : TRIAL_DAYS > 0 ? t('Your {n} free days are over. You are on the free plan.', { n: TRIAL_DAYS }) : t('You are on the free plan.');

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('Lango Pro')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />
      <ScrollView contentContainerStyle={styles.page}>
        <LinearGradient colors={['#F4477A', colors.brand, '#D61F52']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.spark}><Ionicons name="sparkles" size={22} color={colors.brand} /></View>
          <T w="extrabold" size={24} color={colors.white} style={{ marginTop: 14, lineHeight: 31 }} accessibilityRole="header">{t('Speak with confidence, without limits')}</T>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <T w="extrabold" size={40} color={colors.white} style={{ lineHeight: 46 }}>{price}</T>
            <T w="semibold" size={16} color={colors.white} style={{ marginBottom: 7 }}>{t('a month')}</T>
          </View>
          <T size={13} color={colors.white} style={{ marginTop: 4 }}>{t('Cancel any time.')}</T>
        </LinearGradient>

        <View style={[styles.status, isPro && { backgroundColor: colors.goodSoft }]} accessibilityLiveRegion="polite">
          <Ionicons name={isPro ? 'checkmark-circle' : level === 'trial' ? 'gift' : 'information-circle'} size={18} color={isPro ? colors.good : colors.brand} />
          <T w="medium" size={14} style={{ flex: 1, lineHeight: 20 }}>{ready ? status : ' '}</T>
        </View>
        {!isPro && from && WHY[from] && level === 'free' ? <T size={14} color={colors.inkSoft} style={{ marginTop: 10, lineHeight: 21 }}>{t(WHY[from], { n: FREE_RECORDINGS_PER_DAY })}</T> : null}

        <T w="bold" size={17} style={{ marginTop: 22, marginBottom: 10 }} accessibilityRole="header">{t('What Pro adds')}</T>
        <Card>
          {PRO.map((p, i) => (
            <View key={p.icon} style={[styles.item, i === PRO.length - 1 && { marginBottom: 0 }]}>
              <View style={styles.itemIcon}><Ionicons name={p.icon} size={18} color={colors.brand} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semibold" size={15}>{t(p.title)}</T>
                <T size={13} color={colors.inkSoft} style={{ marginTop: 2, lineHeight: 19 }}>{t(p.text, { n: FREE_RECORDINGS_PER_DAY })}{p.note ? ` ${t(p.note)}` : ''}</T>
              </View>
            </View>
          ))}
        </Card>

        <T w="bold" size={17} style={{ marginTop: 22, marginBottom: 10 }} accessibilityRole="header">{t('On the free plan')}</T>
        <Card muted>
          {FREE.map((f, i) => (
            <View key={f} style={{ flexDirection: 'row', gap: 10, marginTop: i ? 8 : 0 }}>
              <Ionicons name="checkmark" size={17} color={colors.good} style={{ marginTop: 2 }} />
              <T size={14} style={{ flex: 1, lineHeight: 20 }}>{t(f, { n: FREE_RECORDINGS_PER_DAY })}</T>
            </View>
          ))}
        </Card>

        {msg ? <T w="medium" size={14} color={msg.good ? colors.good : colors.grammar} style={{ marginTop: 16, lineHeight: 20 }} accessibilityLiveRegion="polite">{t(msg.text)}</T> : null}
        {msg?.again ? <Button label={t('Check again')} icon="refresh" variant="secondary" loading={busy} onPress={again} style={{ marginTop: 10 }} /> : null}

        {!ready ? null : isPro ? (
          server?.pro ? <Button label={t('Manage or cancel')} icon="card-outline" variant="secondary" loading={busy && !msg?.again} onPress={() => go(proPortal)} style={{ marginTop: 18 }} /> : null
        ) : account ? (
          <Button label={t('Subscribe for {price} a month', { price })} icon="sparkles" loading={busy && !msg?.again} onPress={() => go(proCheckout)} style={{ marginTop: 18 }} />
        ) : (
          <>
            <Button label={t('Create an account to subscribe')} icon="person-add" onPress={() => { tap(); router.push({ pathname: '/account', params: { from: 'pro' } }); }} style={{ marginTop: 18 }} />
            <T size={12} color={colors.inkSoft} style={{ marginTop: 8, lineHeight: 18, textAlign: 'center' }}>{t('Pro belongs to your account, so it works on all your devices. Already subscribed? Sign in.')}</T>
          </>
        )}
        <T size={12} color={colors.inkFaint} style={{ marginTop: 12, lineHeight: 18, textAlign: 'center' }}>
          {t('You pay on the secure page of Stripe. Lango never sees your card. {price} is charged every month until you cancel.', { price })}
        </T>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, paddingBottom: 40, width: '100%', maxWidth: 560, alignSelf: 'center' },
  hero: { borderRadius: radius.lg, padding: 20 },
  spark: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.brandSoft, borderRadius: radius.md, padding: 12, marginTop: 14 },
  item: { flexDirection: 'row', gap: 12, marginBottom: 14 },
  itemIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
});
