/// <reference types="node" />
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  THEME_KEY,
  loadThemePreference,
  saveThemePreference,
} from '../../storage/storage';
import {
  COMIC_OPACITY,
  COMIC_OPACITY_CAPS,
  DARK_COLORS,
  LIGHT_COLORS,
  contrastRatio,
  resolveTheme,
  type ThemeColors,
} from '../tokens';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const SRC_ROOT = path.resolve(__dirname, '..', '..');

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      if (full === path.join(SRC_ROOT, 'theme')) continue;
      results.push(...collectSourceFiles(full));
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      results.push(full);
    }
  }
  return results;
}

describe('contrastRatio', () => {
  test('computes standard reference ratios including #RGB shorthand', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#3B2418', '#3B2418')).toBeCloseTo(1, 5);
  });
});

describe('WCAG AA palette contrast', () => {
  const cases: [string, ThemeColors][] = [
    ['light', LIGHT_COLORS],
    ['dark', DARK_COLORS],
  ];

  test.each(cases)('%s theme meets WCAG AA for all required pairs', (_name, t) => {
    expect(contrastRatio(t.text, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.text, t.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.text, t.surfaceAlt)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.textMuted, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.textMuted, t.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.border, t.bg)).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(t.border, t.surface)).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(t.danger, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.danger, t.dangerBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.success, t.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.receiptInk, t.receiptPaper)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.receiptPaper, t.billBackground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.summaryText, t.summaryBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.captionText, t.captionBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.burstInk, t.burstFill)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.cordHandleInk, t.cordHandle)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.cordChipText, t.cordChipBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.cord, t.bg)).toBeGreaterThanOrEqual(3.0);
  });

  test('decorative opacity constants never exceed light (0.18) or dark (0.22) caps', () => {
    expect(COMIC_OPACITY.light.texture).toBeLessThanOrEqual(COMIC_OPACITY_CAPS.light);
    expect(COMIC_OPACITY.light.speedLine).toBeLessThanOrEqual(COMIC_OPACITY_CAPS.light);
    expect(COMIC_OPACITY.dark.texture).toBeLessThanOrEqual(COMIC_OPACITY_CAPS.dark);
    expect(COMIC_OPACITY.dark.speedLine).toBeLessThanOrEqual(COMIC_OPACITY_CAPS.dark);
  });

  test('neither theme uses pure white or pure black for bg, surface, text, or cord tokens', () => {
    for (const t of [LIGHT_COLORS, DARK_COLORS]) {
      for (const token of [
        t.bg,
        t.surface,
        t.surfaceAlt,
        t.text,
        t.receiptPaper,
        t.cord,
        t.cordHandle,
        t.cordHandleInk,
        t.cordChipBg,
        t.cordChipText,
      ]) {
        expect(token.toUpperCase()).not.toBe('#FFFFFF');
        expect(token.toUpperCase()).not.toBe('#000000');
      }
    }
  });
});

describe('resolveTheme', () => {
  test('returns explicit preference regardless of system scheme', () => {
    expect(resolveTheme('light', 'dark')).toBe('light');
    expect(resolveTheme('light', 'light')).toBe('light');
    expect(resolveTheme('light', null)).toBe('light');
    expect(resolveTheme('light', undefined)).toBe('light');

    expect(resolveTheme('dark', 'light')).toBe('dark');
    expect(resolveTheme('dark', 'dark')).toBe('dark');
    expect(resolveTheme('dark', null)).toBe('dark');
    expect(resolveTheme('dark', undefined)).toBe('dark');
  });

  test('follows system scheme when preference is system, defaulting to light', () => {
    expect(resolveTheme('system', 'dark')).toBe('dark');
    expect(resolveTheme('system', 'light')).toBe('light');
    expect(resolveTheme('system', null)).toBe('light');
    expect(resolveTheme('system', undefined)).toBe('light');
  });
});

describe('theme preference storage', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
  });

  test('defaults to system when nothing is stored', async () => {
    expect(await loadThemePreference()).toBe('system');
  });

  test('saves and loads system, light, and dark under habitTheme.v1', async () => {
    expect(THEME_KEY).toBe('habitTheme.v1');
    for (const pref of ['light', 'dark', 'system'] as const) {
      expect(await saveThemePreference(pref)).toBe(true);
      expect(await AsyncStorage.getItem(THEME_KEY)).toBe(pref);
      expect(await loadThemePreference()).toBe(pref);
    }
  });

  test('invalid stored value falls back to system', async () => {
    await AsyncStorage.setItem(THEME_KEY, 'sepia');
    expect(await loadThemePreference()).toBe('system');
    await AsyncStorage.setItem(THEME_KEY, '{"bad":true}');
    expect(await loadThemePreference()).toBe('system');
  });

  test('failing storage does not throw', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('disk error'));
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));
    await expect(loadThemePreference()).resolves.toBe('system');
    await expect(saveThemePreference('dark')).resolves.toBe(false);
  });
});

describe('no hard-coded colors outside src/theme', () => {
  const colorPattern =
    /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|\b(?:rgb|rgba|hsl|hsla)\s*\(|['"](?:white|black|red|blue|green|gray|grey|yellow|orange|purple|pink|brown)['"]/g;

  test('no source file outside src/theme contains hard-coded color literals', () => {
    const files = collectSourceFiles(SRC_ROOT);
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const matches = content.match(colorPattern);
      if (matches && matches.length > 0) {
        const rel = path.relative(SRC_ROOT, filePath);
        violations.push(`${rel}: ${matches.join(', ')}`);
      }
    }

    expect(violations).toEqual([]);
  });
});
