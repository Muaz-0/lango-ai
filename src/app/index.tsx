import { Redirect } from 'expo-router';
import { useStore } from '@/lib/store';
import { Loading } from '@/components/Loading';

export default function Index() {
  const { ready, profile } = useStore();
  if (!ready) return <Loading />;
  return <Redirect href={profile ? '/home' : '/welcome'} />;
}
