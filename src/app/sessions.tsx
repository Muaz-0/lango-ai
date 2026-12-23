// Records: every past session. Opened from Profile and from Home. The list loads only when this opens.
import { LazyScreen } from '@/components/LazyScreen';
import { useRouter } from 'expo-router';
import { colors } from '@/lib/theme';

const load = () => import('@/components/SessionsScreen').then((m) => m.default);
const NONE = {};

export default function Sessions() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} light background={colors.bg} onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />;
}
