// The language a person practices speaking. Separate from the app language (see i18n.ts):
// someone can use the app in English while practicing Arabic, or the other way round.
export type Target = 'en' | 'ar';
export type Variety = 'msa' | 'egy' | 'lev' | 'gulf';

export const TARGETS: { key: Target; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'ar', label: 'Arabic' },
];

/** Fusha first: it is understood everywhere and is what most courses teach. */
export const VARIETIES: { key: Variety; label: string }[] = [
  { key: 'msa', label: 'Fusha (MSA)' },
  { key: 'egy', label: 'Egyptian' },
  { key: 'lev', label: 'Levantine' },
  { key: 'gulf', label: 'Gulf' },
];

export const isVariety = (v: unknown): v is Variety => VARIETIES.some((x) => x.key === v);
export const varietyLabel = (v?: Variety | null) => VARIETIES.find((x) => x.key === v)?.label || 'Fusha (MSA)';
