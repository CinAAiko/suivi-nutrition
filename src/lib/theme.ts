export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'portal_theme';
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'system';
export const THEME_COLOR_LIGHT = '#f4f4f5';
export const THEME_COLOR_DARK = '#09090b';

export function hasBrowserStorage(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.localStorage?.getItem === 'function' &&
    typeof window.localStorage?.setItem === 'function'
  );
}

export function isValidThemePreference(val: unknown): val is ThemePreference {
  return val === 'light' || val === 'dark' || val === 'system';
}

export function readStoredTheme(): ThemePreference {
  if (!hasBrowserStorage()) return DEFAULT_THEME_PREFERENCE;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidThemePreference(raw) ? raw : DEFAULT_THEME_PREFERENCE;
  } catch {
    return DEFAULT_THEME_PREFERENCE;
  }
}

export function writeStoredTheme(pref: ThemePreference): void {
  if (!hasBrowserStorage()) return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function resolveTheme(
  pref: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (pref === 'light') return 'light';
  if (pref === 'dark') return 'dark';
  return systemPrefersDark ? 'dark' : 'light';
}

export function getThemeColor(resolved: ResolvedTheme): string {
  return resolved === 'dark' ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyResolvedThemeToDom(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;

  const themeColor = getThemeColor(resolved);
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  if (metas.length > 0) {
    metas.forEach((meta) => {
      meta.removeAttribute('media');
      meta.setAttribute('content', themeColor);
    });
  } else if (document.head) {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    meta.setAttribute('content', themeColor);
    document.head.appendChild(meta);
  }
}

export const THEME_INIT_SCRIPT = `(function(){try{var k='${THEME_STORAGE_KEY}';var p='system';if(typeof localStorage!=='undefined'&&typeof localStorage.getItem==='function'){var s=localStorage.getItem(k);if(s==='light'||s==='dark'||s==='system'){p=s;}}var d=p==='dark'||(p==='system'&&typeof window.matchMedia==='function'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light';var c=d?'${THEME_COLOR_DARK}':'${THEME_COLOR_LIGHT}';var m=document.querySelectorAll('meta[name="theme-color"]');if(m.length>0){for(var i=0;i<m.length;i++){m[i].removeAttribute('media');m[i].setAttribute('content',c);}}else if(document.head){var e=document.createElement('meta');e.setAttribute('name','theme-color');e.setAttribute('content',c);document.head.appendChild(e);}}catch(e){}})();`;
