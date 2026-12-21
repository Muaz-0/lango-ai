import { Redirect } from 'expo-router';
import { useStore } from '@/lib/store';
import { Loading } from '@/components/Loading';

// Home is the landing screen: one clear next step (start recording) and nothing else competing for attention.
export default function Index() {
  const { ready, profile } = useStore();
  if (!ready) return <Loading />;
  return <Redirect href={profile ? '/home' : '/welcome'} />;
}
