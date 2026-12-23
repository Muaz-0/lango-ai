// My performance. The screen loads only when this tab opens.
import { LazyScreen } from '@/components/LazyScreen';
import { useRouter } from 'expo-router';
import { colors } from '@/lib/theme';

const load = () => import('@/components/PerformanceScreen').then((m) => m.default);
const NONE = {};

export default function Performance() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} light background={colors.bg} onGiveUp={() => router.navigate('/home')} />;
}
