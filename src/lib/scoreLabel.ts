// The words above the score match the score: no "Great start" for a 2 out of 10.
// No runtime imports, so the unit tests can run it directly.

/** English key of the label for an overall score from 0 to 10 (translated with t()). */
export function scoreLabel(overall: number): string {
  const s = Number.isFinite(overall) ? overall : 0;
  if (s >= 8.5) return 'Excellent work';
  if (s >= 7) return 'Nice job';
  if (s >= 5.5) return 'Good progress';
  if (s >= 4) return 'Great start';
  return 'Keep going';
}

/** A session that was spoken (recorded or a live talk). Typed text and samples have no voice to judge. */
export const wasSpoken = (source: string) => source === 'voice' || source === 'talk';
