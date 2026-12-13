import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'rc_control_theme';

export function isValidThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function getStoredThemePreference(storage?: Pick<Storage, 'getItem'> | null): ThemePreference {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    const raw = store?.getItem(THEME_STORAGE_KEY);
    return isValidThemePreference(raw) ? raw : 'light';
  } catch {
    return 'light';
  }
}

export function persistThemePreference(
  preference: ThemePreference,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    store?.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Ignore restricted storage environments cleanly
  }
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (preference === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return preference;
}

export function applyDocumentTheme(
  resolvedTheme: ResolvedTheme,
  doc?: Pick<Document, 'documentElement' | 'querySelector'> | null,
): void {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : null);
  if (!targetDoc) return;

  targetDoc.documentElement.dataset.theme = resolvedTheme;
  targetDoc.documentElement.style.colorScheme = resolvedTheme;

  const themeMeta = targetDoc.querySelector?.('meta[name="theme-color"]');
  if (themeMeta && 'setAttribute' in themeMeta) {
    themeMeta.setAttribute('content', resolvedTheme === 'dark' ? '#171A1E' : '#1C2025');
  }
}

function subscribeToSystemTheme(callback: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', callback);
    return () => mq.removeEventListener('change', callback);
  }
  mq.addListener(callback);
  return () => mq.removeListener(callback);
}

function getSystemDarkSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Manages Light / Dark / System theme selection, OS media query synchronization,
 * document root CSS variables, and localStorage persistence.
 */
export function useTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    getStoredThemePreference(),
  );

  const systemPrefersDark = useSyncExternalStore(
    subscribeToSystemTheme,
    getSystemDarkSnapshot,
    () => false,
  );

  const resolvedTheme = resolveTheme(preference, systemPrefersDark);

  useEffect(() => {
    applyDocumentTheme(resolvedTheme);
  }, [resolvedTheme]);

  const setThemePreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    persistThemePreference(next);
  }, []);

  return {
    themePreference: preference,
    resolvedTheme,
    systemPrefersDark,
    setThemePreference,
  };
}
