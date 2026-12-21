import { Redirect } from 'expo-router';
import { useStore } from '@/lib/store';
import { Loading } from '@/components/Loading';

// Record is the landing screen: someone who opens Lango can start speaking straight away.
export default function Index() {
  const { ready, profile } = useStore();
  if (!ready) return <Loading />;
  return <Redirect href={profile ? '/practice' : '/welcome'} />;
}
