// App language. The interface can be English, Arabic, French, Spanish or German. It is separate from the
// language being practiced (see target.ts). Text is looked up by its English wording, so anything
// missing simply shows in English.
import { Platform } from 'react-native';

export type Lang = 'en' | 'ar' | 'fr' | 'es' | 'de';
export const LANGS: Lang[] = ['en', 'ar', 'fr', 'es', 'de'];
export const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang);

let current: Lang = 'en';
export const setCurrentLang = (l: Lang) => { current = l; };
export const getLang = (): Lang => current;

// The learner's own first language. Not the app language: someone can read the menus in English
// and still want explanations and practice sentences in Arabic. Until they choose one, the app
// language is used, which is what Lango did before this setting existed.
let native: Lang | null = null;
export const setNativeLang = (l: Lang | null | undefined) => { native = isLang(l) ? l : null; };
export const getNative = (): Lang => native ?? current;
export const isRTL = () => current === 'ar';

const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
export const hasArabic = (s: string) => ARABIC.test(s);
/** True when Arabic letters outnumber Latin ones, so an English tip quoting one Arabic word stays English. */
export function mostlyArabic(s: string) {
  if (!ARABIC.test(s)) return false;
  const ar = (s.match(/[\u0621-\u064A\u066E-\u06D3\u0750-\u077F]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  return ar >= latin;
}

/** The phone or browser language, used until the person picks one. */
export function deviceLang(): Lang {
  try {
    const tag = Platform.OS === 'web'
      ? (typeof navigator !== 'undefined' ? navigator.language : '')
      : Intl.DateTimeFormat().resolvedOptions().locale;
    const code = String(tag || '').slice(0, 2).toLowerCase();
    return isLang(code) ? code : 'en';
  } catch {
    return 'en';
  }
}

type Vars = Record<string, string | number>;
const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s);

// Each language loads only when it is used, so nobody downloads five languages to read one.
// A dictionary that is not loaded yet (or failed to load) shows English.
type Dict = Record<string, string>;
const loaded: Partial<Record<Lang, Dict>> = {};
const pending: Partial<Record<Lang, Promise<void>>> = {};
export const hasDict = (l: Lang) => l === 'en' || !!loaded[l];
export function loadDict(l: Lang): Promise<void> {
  if (hasDict(l)) return Promise.resolve();
  const get: Promise<Dict> = l === 'ar' ? import('./i18n-ar').then((m) => m.AR)
    : l === 'fr' ? import('./i18n-fr').then((m) => m.FR)
    : l === 'es' ? import('./i18n-es').then((m) => m.ES)
    : import('./i18n-de').then((m) => m.DE);
  return (pending[l] ??= get.then(
    (d) => { loaded[l] = d; },
    (e) => { delete pending[l]; throw e; },
  ));
}

/** loadDict, but a request that stalls counts as failed after `ms`, so nobody waits on a blank screen. */
export function loadDictWithin(l: Lang, ms = 4000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('slow')), ms); });
  return Promise.race([loadDict(l), late]).finally(() => clearTimeout(timer));
}

export function translate(lang: Lang, s: string, vars?: Vars) {
  const dict = loaded[lang] ?? null;
  const out = dict ? dict[s] ?? s : s;
  return fill(out, vars);
}

/** Translate with the current language. Safe to call anywhere, including outside components. */
export function tr(s: string, vars?: Vars) {
  return translate(current, s, vars);
}

/**
 * A language name inside a sentence ("Check my {language}"). French and Spanish write
 * language names in lower case there, unlike on a label. German keeps the capital.
 */
export function langInText(englishName: string, lang: Lang = current) {
  const s = translate(lang, englishName);
  return lang === 'fr' || lang === 'es' ? s.toLocaleLowerCase(lang) : s;
}

/** Short weekday letters, Sunday first, matching Date.getDay(). */
const DAY_LETTERS: Record<Lang, string[]> = {
  en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
  ar: ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'],
  fr: ['D', 'L', 'M', 'M', 'J', 'V', 'S'],
  es: ['D', 'L', 'M', 'X', 'J', 'V', 'S'],
  de: ['S', 'M', 'D', 'M', 'D', 'F', 'S'],
};
export const dayLetter = (day: number) => DAY_LETTERS[current][day] ?? '';

const MONTHS: Partial<Record<Lang, string[]>> = {
  fr: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'],
  de: ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'],
};
/** Date and time in French, Spanish or German style (24 hour clock). Null for other languages. */
export function latinDate(d: Date): { date: string; time: string } | null {
  const months = MONTHS[current];
  if (!months) return null;
  return { date: `${d.getDate()}${current === 'de' ? '.' : ''} ${months[d.getMonth()]}`, time: `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` };
}

/** Icons that point "forward" are mirrored in Arabic. */
const MIRROR: Record<string, string> = {
  'chevron-forward': 'chevron-back',
  'chevron-back': 'chevron-forward',
  'arrow-forward': 'arrow-back',
  'arrow-back': 'arrow-forward',
  'arrow-forward-circle': 'arrow-back-circle',
  'arrow-forward-circle-outline': 'arrow-back-circle-outline',
};
export function dirIcon<T extends string>(name: T): T {
  return (current === 'ar' ? MIRROR[name] ?? name : name) as T;
}

/**
 * Space on the side where a line starts (the left in English, the right in Arabic).
 * Phones understand marginStart, but the web build pins it to the left, so pick the side here.
 */
export const startSpace = (n: number) => (current === 'ar' ? { marginRight: n } : { marginLeft: n });
export const startBorder = (width: number, color: string) =>
  current === 'ar' ? { borderRightWidth: width, borderRightColor: color } : { borderLeftWidth: width, borderLeftColor: color };
export const sidePadding = (startPad: number, endPad: number) =>
  current === 'ar' ? { paddingRight: startPad, paddingLeft: endPad } : { paddingLeft: startPad, paddingRight: endPad };

/** Keeps a phone number or code in reading order inside Arabic text. */
export const ltr = (s: string) => (current === 'ar' ? `\u200E${s}\u200E` : s);

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
/** Sunday first, matching Date.getDay(). */
export const AR_DAY_LETTERS = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];

export function arTime(d: Date) {
  const h = d.getHours();
  const h12 = h % 12 || 12;
  return `${h12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
}
export function arDate(d: Date) {
  return `${d.getDate()} ${AR_MONTHS[d.getMonth()]}`;
}
