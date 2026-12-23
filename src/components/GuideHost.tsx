// Shows the guide over the whole app while it is open. Closed (almost always), it renders nothing and none
// of the tour's code is loaded.
import { createElement } from 'react';
import { useGuide } from '@/lib/guide';

export function GuideHost() {
  const tour = useGuide();
  return tour ? createElement(tour) : null;
}
