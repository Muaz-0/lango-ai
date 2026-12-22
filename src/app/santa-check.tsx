// The owner's set-up page for Santa (his model and his voice). Nothing in the app links to it, and its code
// (src/components/SantaCheck.tsx) is loaded only when this address is opened.
import { useRouter } from 'expo-router';
import { LazyScreen } from '@/components/LazyScreen';
import { colors } from '@/lib/theme';

const load = () => import('@/components/SantaCheck').then((m) => m.default);
const NONE = {};

export default function SantaCheckRoute() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} background={colors.bg} onGiveUp={() => router.replace('/home')} />;
}
