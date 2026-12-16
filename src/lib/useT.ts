import { useCallback } from 'react';
import { useStore } from './store';
import { translate, type Lang } from './i18n';

/** Translation for components: re-renders when the language changes. */
export function useT() {
  const { lang, setLang } = useStore();
  const t = useCallback((s: string, vars?: Record<string, string | number>) => translate(lang, s, vars), [lang]);
  return { t, lang, rtl: lang === 'ar', setLang: setLang as (l: Lang) => void };
}
