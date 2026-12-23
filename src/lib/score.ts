// The learner's score: points earned by practising, and the league they put the learner in.
// Counted from the saved learning profile only, every time, so it can never drift from what was really
// done: 10 points for each different sentence said right (saying one sentence again adds nothing), and 50
// more for each target while it is mastered (which needs evidence over several days, see statusOf). Nothing is given for opening the app or for tapping a button.
// There is no ranking against other people here: Lango has no other players to show.
// No runtime imports, so the unit tests run it directly: callers pass in statusOf from skills.ts.
import type { Learning, Skill, SkillStatus } from './types';

export const POINTS_RIGHT = 10;
export const POINTS_MASTERED = 50;

export type League = 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';
/** Each league starts at this many points. Everyone starts in Bronze. */
export const LEAGUES: { name: League; from: number }[] = [
  { name: 'Bronze', from: 0 },
  { name: 'Silver', from: 150 },
  { name: 'Gold', from: 500 },
  { name: 'Platinum', from: 1200 },
  { name: 'Diamond', from: 2500 },
];

export type Score = {
  points: number;
  /** Different sentences said right, and targets mastered: what the points are made of. */
  right: number;
  mastered: number;
  league: League;
  /** The league after this one, how many points are missing, and how far along (0 to 1). Null at the top. */
  next: League | null;
  toNext: number;
  progress: number;
};

export function scoreOf(l: Learning | undefined, statusOf: (s: Skill) => SkillStatus, target?: string): Score {
  const skills = (l?.skills || []).filter((s) => !target || s.target === target);
  const right = skills.reduce((a, s) => a + (s.rightPrompts?.length || 0), 0);
  const mastered = skills.filter((s) => statusOf(s) === 'mastered').length;
  const points = right * POINTS_RIGHT + mastered * POINTS_MASTERED;
  let i = 0;
  while (i + 1 < LEAGUES.length && points >= LEAGUES[i + 1].from) i++;
  const up = LEAGUES[i + 1];
  return {
    points, right, mastered,
    league: LEAGUES[i].name,
    next: up ? up.name : null,
    toNext: up ? up.from - points : 0,
    progress: up ? (points - LEAGUES[i].from) / (up.from - LEAGUES[i].from) : 1,
  };
}
