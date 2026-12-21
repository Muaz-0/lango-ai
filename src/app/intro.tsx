// How Lango works, in three pages. Shown once right after a new learner sets up their profile (?first=1),
// and any time later from Profile > App guide.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { HowItWorks } from '@/components/HowItWorks';

export default function Intro() {
  const router = useRouter();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const isFirst = first === '1';
  // A new learner goes straight to Home. Anyone replaying it goes back to where they came from.
  const done = () => (isFirst || !router.canGoBack() ? router.replace('/home') : router.back());
  return <HowItWorks onFinish={done} onSkip={done} finishLabel={isFirst ? "Let's Start" : 'Done'} />;
}
