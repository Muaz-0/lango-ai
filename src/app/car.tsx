// Car mode: the learner's own mistake cards, practised by voice while driving. The screen's code loads only
// when it opens.
import { LazyScreen } from '@/components/LazyScreen';
import { useRouter } from 'expo-router';

const load = () => import('@/components/CarScreen').then((m) => m.default);
const NONE = {};

export default function Car() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} background="#0D0F1F" onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/learn'))} />;
}
