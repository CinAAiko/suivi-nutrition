import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_THEME_PREFERENCE,
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
  getSystemPrefersDark,
  getThemeColor,
  hasBrowserStorage,
  isValidThemePreference,
  readStoredTheme,
  resolveTheme,
  writeStoredTheme,
} from '../theme';

describe('theme helpers', () => {
  it('validates allowed theme preferences', () => {
    assert.equal(isValidThemePreference('light'), true);
    assert.equal(isValidThemePreference('dark'), true);
    assert.equal(isValidThemePreference('system'), true);
    assert.equal(isValidThemePreference('auto'), false);
    assert.equal(isValidThemePreference(''), false);
    assert.equal(isValidThemePreference(null), false);
    assert.equal(isValidThemePreference(undefined), false);
  });

  it('resolves light, dark, and system preferences properly', () => {
    assert.equal(resolveTheme('light', true), 'light');
    assert.equal(resolveTheme('light', false), 'light');
    assert.equal(resolveTheme('dark', true), 'dark');
    assert.equal(resolveTheme('dark', false), 'dark');
    assert.equal(resolveTheme('system', true), 'dark');
    assert.equal(resolveTheme('system', false), 'light');
  });

  it('returns expected theme-color values', () => {
    assert.equal(getThemeColor('light'), THEME_COLOR_LIGHT);
    assert.equal(getThemeColor('dark'), THEME_COLOR_DARK);
    assert.equal(THEME_COLOR_LIGHT, '#f4f4f5');
    assert.equal(THEME_COLOR_DARK, '#09090b');
  });

  it('is SSR-safe without window or localStorage', () => {
    assert.equal(hasBrowserStorage(), false);
    assert.equal(readStoredTheme(), DEFAULT_THEME_PREFERENCE);
    assert.equal(DEFAULT_THEME_PREFERENCE, 'system');
    assert.doesNotThrow(() => writeStoredTheme('light'));
    assert.equal(getSystemPrefersDark(), true);
  });

  it('includes portal_theme key and both theme colors in init script', () => {
    assert.equal(THEME_STORAGE_KEY, 'portal_theme');
    assert.ok(THEME_INIT_SCRIPT.includes('portal_theme'));
    assert.ok(THEME_INIT_SCRIPT.includes('prefers-color-scheme: dark'));
    assert.ok(THEME_INIT_SCRIPT.includes('#f4f4f5'));
    assert.ok(THEME_INIT_SCRIPT.includes('#09090b'));
    assert.ok(THEME_INIT_SCRIPT.includes('meta[name="theme-color"]'));
  });
});
