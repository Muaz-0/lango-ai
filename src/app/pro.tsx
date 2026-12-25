// Lango Pro: what it adds, what it costs, and the way to subscribe, manage or cancel. The screen's code
// loads only when this route opens. Opening it asks the server nothing.
import { useRouter } from 'expo-router';
import { LazyScreen } from '@/components/LazyScreen';
import { colors } from '@/lib/theme';

const load = () => import('@/components/ProScreen').then((m) => m.ProScreen);
const NONE = {};

export default function Pro() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} background={colors.bg} light onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />;
}
