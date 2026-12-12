import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { Logo } from '@/components/ui';

export default function Index() {
  const { ready, profile } = useStore();
  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
        <Logo size={88} />
      </View>
    );
  }
  return <Redirect href={profile ? '/home' : '/welcome'} />;
}
