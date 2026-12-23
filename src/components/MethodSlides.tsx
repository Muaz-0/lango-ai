// The top of Home says how Lango teaches, one short line at a time, sliding sideways: you learn from your
// own mistakes. When the learner has really fixed some, one line says how many; nothing is claimed before.
import { View } from 'react-native';
import { SlidingLines } from './SlidingLines';
import { useT } from '@/lib/useT';

const LINES = [
  'Your own mistakes are your best lessons.',
  'Hear it, fix it, say it right.',
  'Fix it in your own voice and it stays.',
  'Every mistake you fix makes you stronger.',
];

export function MethodSlides({ mastered, right }: { mastered: number; right: number }) {
  const { t } = useT();
  // The learner's own proof comes first, when there is one.
  const proof = mastered > 0 ? t('Mistakes you have mastered: {n}. You are getting better.', { n: mastered }) : right > 0 ? t('Sentences you now say right: {n}. Keep going.', { n: right }) : null;
  return (
    <View style={{ marginTop: 16 }}>
      <SlidingLines lines={[...(proof ? [proof] : []), ...LINES.map((x) => t(x))]} />
    </View>
  );
}
