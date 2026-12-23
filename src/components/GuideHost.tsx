// Shows the guide over the whole app while it is open. Closed (almost always), it renders nothing and none
// of the tour's code is loaded.
import { createElement } from 'react';
import { useGuide, useSection } from '@/lib/guide';
import { SectionSheet } from './SectionGuide';

export function GuideHost() {
  const tour = useGuide();
  const section = useSection();
  if (tour) return createElement(tour);
  return section ? <SectionSheet section={section} /> : null;
}
