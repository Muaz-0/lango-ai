// Practice your presentation. The screen loads only when this opens.
import { LazyScreen } from '@/components/LazyScreen';
import { useRouter } from 'expo-router';

const load = () => import('@/components/PresentScreen').then((m) => m.default);
const NONE = {};

export default function Present() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} light background="#F6F6F9" onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/learn'))} />;
}
