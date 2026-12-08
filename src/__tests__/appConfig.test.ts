/// <reference types="node" />
import * as fs from 'node:fs';
import * as path from 'node:path';

interface AppJson {
  expo: {
    name: string;
    slug: string;
    scheme: string;
    version: string;
    orientation: string;
    userInterfaceStyle: string;
    icon: string;
    ios: { bundleIdentifier: string };
    android: {
      package: string;
      adaptiveIcon: {
        foregroundImage: string;
        backgroundImage: string;
        monochromeImage: string;
        backgroundColor: string;
      };
    };
    web: { favicon: string };
    plugins: (string | [string, Record<string, unknown>])[];
  };
}

const ROOT = path.resolve(__dirname, '..', '..');

function assertAssetExists(relPath: string): void {
  const fullPath = path.resolve(ROOT, relPath);
  expect(fs.existsSync(fullPath)).toBe(true);
}

describe('app.json config sanity', () => {
  const raw = fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8');
  const config = JSON.parse(raw) as AppJson;
  const expo = config.expo;

  test('has expected identity and semver version', () => {
    expect(expo.name).toBe('Punchout');
    expect(expo.slug).toBe('punchout');
    expect(expo.scheme).toBe('punchout');
    expect(expo.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(expo.android.package).toBe('com.marco07tech.punchout');
    expect(expo.ios.bundleIdentifier).toBe('com.marco07tech.punchout');
    expect(expo.userInterfaceStyle).toBe('automatic');
    expect(expo.orientation).toBe('portrait');
  });

  test('every referenced icon, splash, notification, and favicon asset exists', () => {
    assertAssetExists(expo.icon);
    assertAssetExists(expo.android.adaptiveIcon.foregroundImage);
    assertAssetExists(expo.android.adaptiveIcon.backgroundImage);
    assertAssetExists(expo.android.adaptiveIcon.monochromeImage);
    assertAssetExists(expo.web.favicon);

    const splashPlugin = expo.plugins.find(
      (p): p is [string, Record<string, unknown>] => Array.isArray(p) && p[0] === 'expo-splash-screen'
    );
    expect(splashPlugin).toBeDefined();
    expect(typeof splashPlugin?.[1].image).toBe('string');
    assertAssetExists(splashPlugin![1].image as string);
    const splashDark = splashPlugin?.[1].dark as Record<string, unknown> | undefined;
    expect(splashDark).toBeDefined();
    expect(typeof splashDark?.backgroundColor).toBe('string');

    const notifPlugin = expo.plugins.find(
      (p): p is [string, Record<string, unknown>] => Array.isArray(p) && p[0] === 'expo-notifications'
    );
    expect(notifPlugin).toBeDefined();
    expect(typeof notifPlugin?.[1].icon).toBe('string');
    assertAssetExists(notifPlugin![1].icon as string);
  });
});
