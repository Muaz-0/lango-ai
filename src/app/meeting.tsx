// Practice your meeting: pick the meeting to rehearse. The list itself loads only when this opens.
import { LazyScreen } from '@/components/LazyScreen';
import { useRouter } from 'expo-router';

const load = () => import('@/components/MeetingHub').then((m) => m.default);
const NONE = {};

export default function Meeting() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} background="#0E1020" onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/learn'))} />;
}
