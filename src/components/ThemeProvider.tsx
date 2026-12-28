'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_THEME_PREFERENCE,
  THEME_STORAGE_KEY,
  applyResolvedThemeToDom,
  getSystemPrefersDark,
  isValidThemePreference,
  readStoredTheme,
  resolveTheme,
  writeStoredTheme,
  type ResolvedTheme,
  type ThemePreference,
} from '@/lib/theme';

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (next: ThemePreference) => void;
  mounted: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: DEFAULT_THEME_PREFERENCE,
  resolvedTheme: 'dark',
  setTheme: () => {},
  mounted: false,
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>(DEFAULT_THEME_PREFERENCE);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('dark');
  const [mounted, setMounted] = useState(false);

  // Sync from storage & system on initial mount
  useEffect(() => {
    const stored = readStoredTheme();
    const resolved = resolveTheme(stored, getSystemPrefersDark());
    setThemeState(stored);
    setResolvedTheme(resolved);
    applyResolvedThemeToDom(resolved);
    setMounted(true);
  }, []);

  // Listen to OS color-scheme changes while in 'system' mode
  useEffect(() => {
    if (!mounted || theme !== 'system') return;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = (prefersDark: boolean) => {
      const nextResolved = resolveTheme('system', prefersDark);
      setResolvedTheme(nextResolved);
      applyResolvedThemeToDom(nextResolved);
    };

    apply(mediaQuery.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      apply(event.matches);
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
    // Fallback for older iOS Safari
    if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(handleChange);
      return () => mediaQuery.removeListener(handleChange);
    }
  }, [mounted, theme]);

  // Sync across browser tabs/windows via storage event
  useEffect(() => {
    if (!mounted || typeof window === 'undefined') return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const nextPref = isValidThemePreference(event.newValue)
        ? event.newValue
        : DEFAULT_THEME_PREFERENCE;
      const nextResolved = resolveTheme(nextPref, getSystemPrefersDark());
      setThemeState(nextPref);
      setResolvedTheme(nextResolved);
      applyResolvedThemeToDom(nextResolved);
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [mounted]);

  const setTheme = useCallback((next: ThemePreference) => {
    const nextResolved = resolveTheme(next, getSystemPrefersDark());
    setThemeState(next);
    setResolvedTheme(nextResolved);
    writeStoredTheme(next);
    applyResolvedThemeToDom(nextResolved);
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme, mounted }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
