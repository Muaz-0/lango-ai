// Turning on the Live Coach: its own step, right after the introduction for a new person (?first=1), and
// any time later. The screen loads only when this route opens.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LazyScreen } from '@/components/LazyScreen';
import { getHealth } from '@/lib/api';

const load = () => import('@/components/LiveCoachStep').then((m) => m.LiveCoachStep);

export default function LiveCoach() {
  const router = useRouter();
  const { first } = useLocalSearchParams<{ first?: string }>();
  // A new person arrives on Home with a short welcome.
  const done = () => {
    // On this tap the server is asked once whether voice recognition is set up, so Home can offer it after the welcome.
    if (first === '1') getHealth();
    router.replace(first === '1' ? { pathname: '/home', params: { welcome: '1' } } : '/home');
  };
  return <LazyScreen load={load} props={{ onDone: done }} background="#EC2D5E" onGiveUp={done} />;
}
