// The language a person practices speaking. Separate from the app language (see i18n.ts):
// someone can use the app in English while practicing Spanish, or in Arabic while practicing German.
export type Target = 'en' | 'ar' | 'fr' | 'es' | 'de';
export type Variety = 'msa' | 'egy' | 'lev' | 'gulf';

// t('Work, study, travel') t('Fusha or dialects') t('Travel, work, life') t('Spain and Latin America') t('Germany, Austria, Switzerland')
export const TARGETS: { key: Target; label: string; sub: string }[] = [
  { key: 'en', label: 'English', sub: 'Work, study, travel' },
  { key: 'ar', label: 'Arabic', sub: 'Fusha or dialects' },
  { key: 'fr', label: 'French', sub: 'Travel, work, life' },
  { key: 'es', label: 'Spanish', sub: 'Spain and Latin America' },
  { key: 'de', label: 'German', sub: 'Germany, Austria, Switzerland' },
];

/** Fusha first: it is understood everywhere and is what most courses teach. */
export const VARIETIES: { key: Variety; label: string }[] = [
  { key: 'msa', label: 'Fusha (MSA)' },
  { key: 'egy', label: 'Egyptian' },
  { key: 'lev', label: 'Levantine' },
  { key: 'gulf', label: 'Gulf' },
];

export const isTarget = (v: unknown): v is Target => TARGETS.some((x) => x.key === v);
export const asTarget = (v: unknown): Target => (isTarget(v) ? v : 'en');
export const isVariety = (v: unknown): v is Variety => VARIETIES.some((x) => x.key === v);
export const varietyLabel = (v?: Variety | null) => VARIETIES.find((x) => x.key === v)?.label || 'Fusha (MSA)';
/** English name of the language, to pass through t() for the app language. */
export const targetName = (t?: Target | null) => TARGETS.find((x) => x.key === t)?.label || 'English';
