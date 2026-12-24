// Calendar: connect Google Calendar, see the meetings Lango knows about, update or disconnect. The screen's
// code loads only when it opens. Google sends the learner back to this address after they allow access.
import { LazyScreen } from '@/components/LazyScreen';
import { useRouter } from 'expo-router';
import { colors } from '@/lib/theme';

const load = () => import('@/components/CalendarScreen').then((m) => m.default);
const NONE = {};

export default function Calendar() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} background={colors.bg} light onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />;
}
