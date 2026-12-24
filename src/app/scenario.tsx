// Create your own scenario: the learner describes a conversation in a chat, and Lango sets the scene.
// The screen's code loads only when it opens.
import { LazyScreen } from '@/components/LazyScreen';
import { useRouter } from 'expo-router';
import { colors } from '@/lib/theme';

const load = () => import('@/components/ScenarioBuilder').then((m) => m.default);
const NONE = {};

export default function Scenario() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} background={colors.bg} light onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/learn'))} />;
}
