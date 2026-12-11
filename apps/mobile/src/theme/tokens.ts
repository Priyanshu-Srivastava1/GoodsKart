/**
 * GoodsKart design tokens (mobile). Mirrors apps/admin/src/app/globals.css and docs/design-system.md.
 * Palette: off-white page, white cards, deep navy text and hero bands, electric blue primary, green success,
 * one warm gold accent for money and highlights.
 */
export const colors = {
  // Brand: electric blue on deep navy
  primary: '#2563EB',
  primaryPressed: '#1D4ED8',
  primarySoft: '#EBF1FE',
  primaryTint: '#DBE6FD',
  // Navy text & dark surfaces
  navy: '#0C1B3D',
  navyDeep: '#071230',
  navySoft: '#1B2B52',
  navyLine: 'rgba(255,255,255,0.12)',
  // Warm accent: money, online, highlights (used sparingly)
  accent: '#FFC53D',
  accentSoft: '#FFF6DB',
  // Neutrals
  text: '#0C1B3D',
  textMuted: '#64748B',
  textSubtle: '#94A3B8',
  textInverse: '#FFFFFF',
  textInverseMuted: 'rgba(255,255,255,0.68)',
  /** Page background: cool off-white so white cards stand out. */
  background: '#F8FAFC',
  /** Grey tracks, pressed rows and input wells. */
  canvas: '#EEF2F7',
  surface: '#FFFFFF',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  // Status
  success: '#16A34A',
  successSoft: '#E8F7EE',
  warning: '#D97706',
  warningSoft: '#FFF4DE',
  danger: '#DC2626',
  dangerSoft: '#FDECEC',
  info: '#0284C7',
  infoSoft: '#E4F4FC',
  violet: '#7C3AED',
  violetSoft: '#F1EAFE',
} as const;

export type ColorToken = keyof typeof colors;

/** 4-pt spacing scale */
export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 14,
  xl: 18,
  xxl: 26,
  pill: 999,
} as const;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  extrabold: 'Inter_800ExtraBold',
} as const;

/** Large, readable type (many users read on small phones outdoors). */
export const type = {
  display: { fontFamily: fonts.extrabold, fontSize: 32, lineHeight: 38, letterSpacing: -0.8 },
  h1: { fontFamily: fonts.extrabold, fontSize: 27, lineHeight: 33, letterSpacing: -0.6 },
  h2: { fontFamily: fonts.bold, fontSize: 21, lineHeight: 27, letterSpacing: -0.3 },
  h3: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 23 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 23 },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  smallStrong: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 17 },
  eyebrow: { fontFamily: fonts.bold, fontSize: 11.5, lineHeight: 16, letterSpacing: 0.8, textTransform: 'uppercase' as const },
  stat: { fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 32, letterSpacing: -0.6 },
} as const;

/** Devanagari faces used when the app language is Hindi (they include Latin glyphs too). */
export const hindiFonts: Record<string, string> = {
  [fonts.regular]: 'NotoSansDevanagari_400Regular',
  [fonts.medium]: 'NotoSansDevanagari_500Medium',
  [fonts.semibold]: 'NotoSansDevanagari_600SemiBold',
  [fonts.bold]: 'NotoSansDevanagari_700Bold',
  [fonts.extrabold]: 'NotoSansDevanagari_800ExtraBold',
};

export type TypeVariant = keyof typeof type;

export const shadow = {
  card: {
    shadowColor: '#0C1B3D',
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  raised: {
    shadowColor: '#2563EB',
    shadowOpacity: 0.28,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  float: {
    shadowColor: '#0C1B3D',
    shadowOpacity: 0.14,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
} as const;

/** Tinted icon tiles, as on the stat cards in the reference UI. */
export const tints = {
  blue: { bg: colors.primarySoft, fg: colors.primary },
  green: { bg: colors.successSoft, fg: colors.success },
  amber: { bg: colors.warningSoft, fg: colors.warning },
  violet: { bg: colors.violetSoft, fg: colors.violet },
  sky: { bg: colors.infoSoft, fg: colors.info },
  red: { bg: colors.dangerSoft, fg: colors.danger },
  navy: { bg: colors.navy, fg: colors.textInverse },
  gold: { bg: colors.accentSoft, fg: '#A16207' },
} as const;
export type Tint = keyof typeof tints;
