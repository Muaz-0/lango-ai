// My voice: the one-time voice setup and the page where the voiceprint is checked, turned off or deleted.
// The screen itself (src/components/VoiceScreen.tsx) loads only when this route opens, so its code and the
// sentences in five languages are not downloaded with the app.
import { useRouter } from 'expo-router';
import { LazyScreen } from '@/components/LazyScreen';
import { colors } from '@/lib/theme';

const load = () => import('@/components/VoiceScreen').then((m) => m.default);
const NONE = {};

export default function Voice() {
  const router = useRouter();
  return <LazyScreen load={load} props={NONE} background={colors.ink} onGiveUp={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />;
}
