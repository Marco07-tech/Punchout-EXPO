/**
 * Punchout design tokens — matches the original Stitch design system.
 */
export const COLORS = {
  ink: '#3B2418',
  paper: '#F2E8DA',
  blue: '#8EC5FF',
  white: '#FFFFFF',
  note: '#EADFCC',
  divider: '#D8C9B2',
} as const;

export const FONTS = {
  sans: 'SpaceGrotesk_500Medium',
  sansBold: 'SpaceGrotesk_700Bold',
  mono: 'SpaceMono_400Regular',
  monoBold: 'SpaceMono_700Bold',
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
