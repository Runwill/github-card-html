import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { translate, type MessageKey } from '../lib/i18n';
import type { Lang, Theme } from '../lib/types';

export const THEMES: Theme[] = ['suya', 'light', 'elegant', 'dark'];
export const THEME_CYCLE: Theme[] = ['light', 'dark', 'suya', 'elegant'];

interface PreferencesValue {
  theme: Theme;
  lang: Lang;
  setTheme: (theme: Theme) => void;
  cycleTheme: () => void;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
}

const PreferencesContext = createContext<PreferencesValue | null>(null);

function readInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem('theme');
    if (saved && (THEMES as string[]).includes(saved)) return saved as Theme;
    if (saved === 'system') {
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
  } catch {
    /* noop */
  }
  return 'suya';
}

function readInitialLang(): Lang {
  try {
    const saved = localStorage.getItem('lang');
    if (saved === 'en') return 'en';
  } catch {
    /* noop */
  }
  return 'zh';
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readInitialTheme);
  const [lang, setLangState] = useState<Lang>(readInitialLang);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // The inline first-paint color must not override the active theme in the scrollbar gutter.
    document.documentElement.style.removeProperty('background-color');
    try {
      localStorage.setItem('theme', theme);
    } catch {
      /* noop */
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.documentElement.dataset.lang = lang;
    try {
      localStorage.setItem('lang', lang);
    } catch {
      /* noop */
    }
  }, [lang]);

  const setTheme = useCallback((next: Theme) => setThemeState(next), []);
  const cycleTheme = useCallback(() => {
    setThemeState(current => {
      const index = THEME_CYCLE.indexOf(current);
      return THEME_CYCLE[(index + 1) % THEME_CYCLE.length];
    });
  }, []);
  const setLang = useCallback((next: Lang) => setLangState(next), []);
  const toggleLang = useCallback(() => setLangState((current) => (current === 'zh' ? 'en' : 'zh')), []);
  const t = useCallback((key: MessageKey, params?: Record<string, string | number>) => translate(lang, key, params), [lang]);

  const value = useMemo<PreferencesValue>(
    () => ({ theme, lang, setTheme, cycleTheme, setLang, toggleLang, t }),
    [theme, lang, setTheme, cycleTheme, setLang, toggleLang, t],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesValue {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences must be used inside PreferencesProvider');
  return value;
}
