import { Text, type TextProps } from 'react-native';
import { useI18n } from '@/i18n';
import { colors, hindiFonts, type ColorToken, type TypeVariant, type as typeScale } from '@/theme';

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  color?: ColorToken;
  align?: 'left' | 'center' | 'right';
}

export function AppText({ variant = 'body', color = 'text', align, style, ...rest }: AppTextProps) {
  const { lang } = useI18n();
  const base = typeScale[variant];
  // Hindi: Devanagari font, a little more line height for matras, no negative tracking.
  const hi = lang === 'hi' ? { fontFamily: hindiFonts[base.fontFamily] ?? base.fontFamily, lineHeight: Math.round(base.lineHeight * 1.2), letterSpacing: 0 } : null;
  return <Text {...rest} style={[base, hi, { color: colors[color], textAlign: align }, style]} />;
}
