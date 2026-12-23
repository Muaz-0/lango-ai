// How Lango works, in four pages. Shown once right after a new learner meets Santa (?first=1), and any time
// later from Profile > App guide. The pages load only when this route opens, so they add nothing to the
// app's start.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LazyScreen } from '@/components/LazyScreen';

const load = () => import('@/components/HowItWorks').then((m) => m.HowItWorks);

export default function Intro() {
  const router = useRouter();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const isFirst = first === '1';
  // A new learner goes on to the Live Coach step, then Home. Anyone replaying it goes back to where they came from.
  const done = () => (isFirst ? router.replace({ pathname: '/live-coach', params: { first: '1' } }) : !router.canGoBack() ? router.replace('/home') : router.back());
  return <LazyScreen load={load} props={{ onFinish: done, onSkip: done, finishLabel: isFirst ? "Let's Start" : 'Done' }} background="#3A3F5C" onGiveUp={done} />;
}
