import { describe, expect, it } from 'vitest';
import {
  THEME_STORAGE_KEY,
  applyDocumentTheme,
  getStoredThemePreference,
  persistThemePreference,
  resolveTheme,
} from '../useTheme';

describe('Dual-theme preference & persistence', () => {
  it('defaults to light mode when storage is empty or invalid', () => {
    const emptyStorage = { getItem: () => null };
    const invalidStorage = { getItem: () => 'neon-cyberpunk' };

    expect(getStoredThemePreference(emptyStorage)).toBe('light');
    expect(getStoredThemePreference(invalidStorage)).toBe('light');
  });

  it('persists and restores light, dark, and system selections', () => {
    const backing = new Map<string, string>();
    const storage = {
      getItem: (key: string) => backing.get(key) ?? null,
      setItem: (key: string, val: string) => {
        backing.set(key, val);
      },
    };

    persistThemePreference('dark', storage);
    expect(backing.get(THEME_STORAGE_KEY)).toBe('dark');
    expect(getStoredThemePreference(storage)).toBe('dark');

    persistThemePreference('system', storage);
    expect(getStoredThemePreference(storage)).toBe('system');

    persistThemePreference('light', storage);
    expect(getStoredThemePreference(storage)).toBe('light');
  });

  it('resolves system preference dynamically from OS dark mode state', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('system', true)).toBe('dark');
  });

  it('applies dataset theme, colorScheme, and theme-color meta tag', () => {
    let metaContent = '';
    const mockDoc = {
      documentElement: {
        dataset: {} as Record<string, string>,
        style: { colorScheme: '' } as CSSStyleDeclaration,
      } as HTMLElement,
      querySelector: () =>
        ({
          setAttribute: (_name: string, value: string) => {
            metaContent = value;
          },
        }) as unknown as Element,
    };

    applyDocumentTheme('dark', mockDoc);
    expect(mockDoc.documentElement.dataset.theme).toBe('dark');
    expect(mockDoc.documentElement.style.colorScheme).toBe('dark');
    expect(metaContent).toBe('#171A1E');

    applyDocumentTheme('light', mockDoc);
    expect(mockDoc.documentElement.dataset.theme).toBe('light');
    expect(mockDoc.documentElement.style.colorScheme).toBe('light');
    expect(metaContent).toBe('#1C2025');
  });
});
