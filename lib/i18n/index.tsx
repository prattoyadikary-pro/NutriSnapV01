/**
 * Simple app translations (English and Bangla) for the main screens.
 * The choice is saved on the phone; the first time, it follows the phone's language.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { bn } from './bn';
import { en, type StringKey } from './en';

export type Lang = 'en' | 'bn';
export type { StringKey };

const KEY = 'nutrisnap.language.v1';
const DICTS: Record<Lang, Record<StringKey, string>> = { en, bn };

/** Fill {placeholders} in a string. */
export function format(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function translate(lang: Lang, key: StringKey, vars?: Record<string, string | number>): string {
  return format(DICTS[lang][key] ?? en[key], vars);
}

function deviceLang(): Lang {
  try {
    return getLocales()[0]?.languageCode === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
}

type I18nValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(deviceLang);

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((saved) => {
      if (saved === 'en' || saved === 'bn') setLangState(saved);
    });
  }, []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    AsyncStorage.setItem(KEY, next).catch(() => undefined);
  }, []);

  const value = useMemo<I18nValue>(
    () => ({ lang, setLang, t: (key, vars) => translate(lang, key, vars) }),
    [lang, setLang],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** The current language, or English outside the provider (safe for shared components). */
export function useLang(): Lang {
  return useContext(I18nContext)?.lang ?? 'en';
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}

/** Translated meal type names. */
export const MEAL_KEYS = { breakfast: 'meal.breakfast', lunch: 'meal.lunch', dinner: 'meal.dinner', snack: 'meal.snack' } as const;
