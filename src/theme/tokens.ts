import type { ColorSchemeName } from 'react-native';

export type ThemeMode = 'light' | 'dark';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface ThemeColors {
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  divider: string;
  shadow: string;
  accent: string;
  onAccent: string;
  success: string;
  danger: string;
  dangerBg: string;
  overlay: string;
  /** Featured dark-card surfaces (Today summary card, dark icon button, active group chip). */
  summaryBg: string;
  summaryText: string;
  /** Bill / thermal receipt tokens so the receipt keeps its identity in both modes. */
  billBackground: string;
  receiptPaper: string;
  receiptInk: string;
  printerBody: string;
  /** Comic / manga decorative layer tokens. */
  texture: string;
  burstFill: string;
  burstInk: string;
  captionBg: string;
  captionText: string;
  speedLine: string;
  /** Pull-cord theme switch tokens. */
  cord: string;
  cordHandle: string;
  cordHandleInk: string;
  cordChipBg: string;
  cordChipText: string;
}

export const COMIC_OPACITY_CAPS: Record<ThemeMode, number> = {
  light: 0.18,
  dark: 0.22,
};

export const COMIC_OPACITY: Record<ThemeMode, { texture: number; speedLine: number }> = {
  light: { texture: 0.14, speedLine: 0.12 },
  dark: { texture: 0.18, speedLine: 0.16 },
};

export const LIGHT_COLORS: ThemeColors = {
  bg: '#F2E8DA',
  surface: '#FBF6EC',
  surfaceAlt: '#EADFCC',
  text: '#3B2418',
  textMuted: '#6E5343',
  border: '#3B2418',
  divider: '#D8C9B2',
  shadow: '#3B2418',
  accent: '#8EC5FF',
  onAccent: '#3B2418',
  success: '#236B3E',
  danger: '#8B1E1E',
  dangerBg: '#FDE8E8',
  overlay: 'rgba(59, 36, 24, 0.85)',
  summaryBg: '#3B2418',
  summaryText: '#F2E8DA',
  billBackground: '#3B2418',
  receiptPaper: '#FBF6EC',
  receiptInk: '#3B2418',
  printerBody: '#8EC5FF',
  texture: '#3B2418',
  burstFill: '#FFE066',
  burstInk: '#3B2418',
  captionBg: '#FFE066',
  captionText: '#3B2418',
  speedLine: '#3B2418',
  cord: '#3B2418',
  cordHandle: '#F6E2A8',
  cordHandleInk: '#3B2418',
  cordChipBg: '#3B2418',
  cordChipText: '#F2E8DA',
};

export const DARK_COLORS: ThemeColors = {
  bg: '#17120E',
  surface: '#221B15',
  surfaceAlt: '#2D241C',
  text: '#EFE6D8',
  textMuted: '#B8A898',
  border: '#8A7666',
  divider: '#3E3228',
  shadow: '#5C4A3A',
  accent: '#7AB2ED',
  onAccent: '#17120E',
  success: '#6FD492',
  danger: '#F28B82',
  dangerBg: '#381E1E',
  overlay: 'rgba(10, 8, 6, 0.85)',
  summaryBg: '#2D241C',
  summaryText: '#EFE6D8',
  billBackground: '#120E0B',
  receiptPaper: '#EDE2D0',
  receiptInk: '#2C1B12',
  printerBody: '#7AB2ED',
  texture: '#D5C3AE',
  burstFill: '#C99A2E',
  burstInk: '#17120E',
  captionBg: '#3A2D22',
  captionText: '#EFE6D8',
  speedLine: '#EFE6D8',
  cord: '#C8B6A0',
  cordHandle: '#C99A2E',
  cordHandleInk: '#17120E',
  cordChipBg: '#2D241C',
  cordChipText: '#EFE6D8',
};

export const THEMES: Record<ThemeMode, ThemeColors> = {
  light: LIGHT_COLORS,
  dark: DARK_COLORS,
};

/** Resolve a user theme preference and OS color scheme into 'light' or 'dark'. */
export function resolveTheme(
  preference: ThemePreference,
  systemScheme: ColorSchemeName | null | undefined
): ThemeMode {
  if (preference === 'light' || preference === 'dark') {
    return preference;
  }
  return systemScheme === 'dark' ? 'dark' : 'light';
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  let expanded = clean;
  if (clean.length === 3) {
    expanded = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    throw new Error(`Invalid hex color: "${hex}"`);
  }
  return [
    parseInt(expanded.slice(0, 2), 16),
    parseInt(expanded.slice(2, 4), 16),
    parseInt(expanded.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Compute the WCAG 2.1 contrast ratio between two hex colors (#RGB or #RRGGBB). */
export function contrastRatio(a: string, b: string): number {
  const lumA = relativeLuminance(a);
  const lumB = relativeLuminance(b);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export const FONTS = {
  sans: 'SpaceGrotesk_500Medium',
  sansBold: 'SpaceGrotesk_700Bold',
  mono: 'SpaceMono_400Regular',
  monoBold: 'SpaceMono_700Bold',
  comic: 'Bangers_400Regular',
} as const;

export const BORDERS = {
  standard: 3,
  headerBottom: 6,
  tag: 2,
} as const;

export const SHADOWS = {
  sm: 3,
  md: 4,
  lg: 6,
} as const;
