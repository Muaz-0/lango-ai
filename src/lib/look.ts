// How the cartoon person of a rehearsal call is drawn (src/components/CallCharacter.tsx). The look comes from
// what the learner wrote about the person; what they did not say is filled in the same way every time for the
// same name, so the person does not change between calls. It is a drawing, never a picture of a real person.
// Pure, so it is unit tested.

export const HAIR = ['short', 'long', 'curly', 'bald', 'bun', 'scarf'] as const;
export const HAIR_COLOR = ['black', 'brown', 'blond', 'red', 'grey', 'white'] as const;
export const BEARD = ['none', 'short', 'full'] as const;
export const AGE = ['young', 'adult', 'older'] as const;
export const OUTFIT = ['suit', 'shirt', 'casual'] as const;
export const MOOD = ['friendly', 'neutral', 'serious'] as const;

export type Look = {
  /** Skin tone, 1 (lightest) to 5 (darkest). */
  skin: 1 | 2 | 3 | 4 | 5;
  hair: (typeof HAIR)[number];
  hairColor: (typeof HAIR_COLOR)[number];
  beard: (typeof BEARD)[number];
  glasses: boolean;
  age: (typeof AGE)[number];
  outfit: (typeof OUTFIT)[number];
  mood: (typeof MOOD)[number];
};
/** Only what is known about the person. */
export type LookHint = Partial<Look>;

const one = <T extends string>(list: readonly T[], v: unknown): T | undefined => (list.includes(v as T) ? (v as T) : undefined);

/** A look from anything (a server answer, stored data): only known fields with known values. Undefined when nothing is in it. */
export function cleanLook(raw: unknown): LookHint | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const skin = Number(r.skin);
  const out: LookHint = {
    ...(Number.isInteger(skin) && skin >= 1 && skin <= 5 ? { skin: skin as Look['skin'] } : null),
    ...(one(HAIR, r.hair) ? { hair: one(HAIR, r.hair) } : null),
    ...(one(HAIR_COLOR, r.hairColor) ? { hairColor: one(HAIR_COLOR, r.hairColor) } : null),
    ...(one(BEARD, r.beard) ? { beard: one(BEARD, r.beard) } : null),
    ...(typeof r.glasses === 'boolean' ? { glasses: r.glasses } : null),
    ...(one(AGE, r.age) ? { age: one(AGE, r.age) } : null),
    ...(one(OUTFIT, r.outfit) ? { outfit: one(OUTFIT, r.outfit) } : null),
    ...(one(MOOD, r.mood) ? { mood: one(MOOD, r.mood) } : null),
  };
  return Object.keys(out).length ? out : undefined;
}

/** Whether anything is known about how the person looks (their mood alone is not their looks). */
export const hasLooks = (hint: LookHint | undefined | null) => !!hint && Object.keys(hint).some((k) => k !== 'mood' && k !== 'outfit');

/** A number from a name, the same every time. */
function seed(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ (ch.codePointAt(0) || 0), 16777619);
  return h >>> 0;
}

/**
 * The whole look to draw. What is known (and valid) is kept; the rest is chosen from the name, so it stays the same.
 * `gender` (from the voice chosen for the person) only decides between hair styles when none was given.
 */
export function fullLook(hint: LookHint | undefined | null, name: string, gender: 'female' | 'male'): Look {
  hint = cleanLook(hint);
  const s = seed(name || 'x');
  const pick = <T,>(list: readonly T[], shift: number) => list[(s >>> shift) % list.length];
  const age = hint?.age || 'adult';
  const hair = hint?.hair || (gender === 'female' ? pick(['long', 'bun', 'curly', 'long'] as const, 3) : pick(['short', 'short', 'curly'] as const, 3));
  return {
    skin: hint?.skin || pick([2, 3, 4] as const, 7),
    hair,
    hairColor: hint?.hairColor || (age === 'older' ? 'grey' : pick(['black', 'brown', 'brown'] as const, 11)),
    beard: hint?.beard || 'none',
    glasses: hint?.glasses ?? false,
    age,
    outfit: hint?.outfit || 'shirt',
    mood: hint?.mood || 'neutral',
  };
}
