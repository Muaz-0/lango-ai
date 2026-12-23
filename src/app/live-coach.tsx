// Turning on the Live Coach: its own step, right after the introduction for a new person (?first=1), and
// any time later. The screen loads only when this route opens.
import { useRouter } from 'expo-router';
import { LazyScreen } from '@/components/LazyScreen';

const load = () => import('@/components/LiveCoachStep').then((m) => m.LiveCoachStep);

export default function LiveCoach() {
  const router = useRouter();
  const done = () => router.replace('/home');
  return <LazyScreen load={load} props={{ onDone: done }} background="#EC2D5E" onGiveUp={done} />;
}
