// Practice your mistakes: the learner's most frequent mistakes by kind, and the lessons made from them.
// The screen loads only when this opens.
import { LazyScreen } from '@/components/LazyScreen';
import { useRouter } from 'expo-router';

const load = () => import('@/components/MistakesHub').then((m) => m.default);
const NONE = {};

export default function MistakesIndex() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} light background="#F6F6F9" onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/learn'))} />;
}
