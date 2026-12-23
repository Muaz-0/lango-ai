// Meet Santa: shown once, on first launch. The screen itself (src/components/SantaScreen.tsx) loads only
// when this route opens, so people who already met him never download it with the app.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LazyScreen } from '@/components/LazyScreen';

const load = () => import('@/components/SantaScreen').then((m) => m.default);
const NONE = {};

export default function Santa() {
  const router = useRouter();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const giveUp = () => (first === '1' ? router.replace({ pathname: '/live-coach', params: { first: '1' } }) : !router.canGoBack() ? router.replace('/home') : router.back());
  return <LazyScreen load={load} props={NONE} background="#EC2D5E" onGiveUp={giveUp} />;
}
