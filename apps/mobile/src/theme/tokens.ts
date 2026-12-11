/**
 * GoodsKart design tokens (mobile). Mirrors apps/admin/src/app/globals.css and docs/design-system.md.
 * Palette: white surfaces, navy text, blue primary, green success.
 */
export const colors = {
  // Brand
  primary: '#1E5EFF',
  primaryPressed: '#1648CC',
  primarySoft: '#EAF0FF',
  // Navy text & dark surfaces
  navy: '#0B1B3F',
  navyDeep: '#081430',
  navySoft: '#14264F',
  // Neutrals
  text: '#0B1B3F',
  textMuted: '#5B6B8C',
  textSubtle: '#8B97B0',
  textInverse: '#FFFFFF',
  background: '#FFFFFF',
  /** Light grey for grouped sections and inputs on the white page. */
  canvas: '#F5F7FB',
  surface: '#FFFFFF',
  border: '#E5E9F2',
  borderStrong: '#CDD5E4',
  // Status
  success: '#16A34A',
  successSoft: '#E7F7EE',
  warning: '#D97706',
  warningSoft: '#FFF4DE',
  danger: '#DC2626',
  dangerSoft: '#FDECEC',
  info: '#0EA5E9',
  infoSoft: '#E5F5FD',
  violet: '#6D5BF5',
  violetSoft: '#EFECFF',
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
  lg: 16,
  xl: 20,
  xxl: 28,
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
  display: { fontFamily: fonts.extrabold, fontSize: 32, lineHeight: 40, letterSpacing: -0.6 },
  h1: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  h2: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
  h3: { fontFamily: fonts.semibold, fontSize: 19, lineHeight: 25, letterSpacing: -0.1 },
  body: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24 },
  small: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  smallStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  caption: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, letterSpacing: 0.6, textTransform: 'uppercase' as const },
  stat: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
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
    shadowColor: '#0B1B3F',
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  raised: {
    shadowColor: '#1E5EFF',
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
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
} as const;
export type Tint = keyof typeof tints;
