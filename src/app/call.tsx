// A rehearsal as a call: the person described is on screen as a cartoon and the two talk hands-free.
// The screen's code loads only when it opens.
import { LazyScreen } from '@/components/LazyScreen';
import { useRouter } from 'expo-router';

const load = () => import('@/components/CallScreen').then((m) => m.default);
const NONE = {};

export default function Call() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} background="#0D0F1F" onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/learn'))} />;
}
