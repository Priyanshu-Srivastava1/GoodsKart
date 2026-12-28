import { useContext, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps, type ViewStyle } from 'react-native';
import { colors, radius, space } from '@/theme';
import { AppText } from './AppText';
import { FooterPress } from './error-spots';
import { Icon, type IconName } from './Icon';

type Variant = 'primary' | 'secondary' | 'ghost' | 'dark' | 'danger' | 'success' | 'outline';
type Size = 'lg' | 'md' | 'sm';

export interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  title: string;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  iconLeft?: IconName;
  /** Something else than an icon before the title, e.g. a logo. */
  left?: ReactNode;
  iconRight?: IconName;
  fullWidth?: boolean;
  style?: ViewStyle;
}

const palette: Record<Variant, { bg: string; pressed: string; fg: 'textInverse' | 'text' | 'primary' | 'danger'; border?: string }> = {
  primary: { bg: colors.primary, pressed: colors.primaryPressed, fg: 'textInverse' },
  secondary: { bg: colors.surface, pressed: colors.canvas, fg: 'text', border: colors.borderStrong },
  ghost: { bg: colors.primarySoft, pressed: colors.primaryTint, fg: 'primary' },
  dark: { bg: colors.navy, pressed: colors.navyDeep, fg: 'textInverse' },
  danger: { bg: colors.dangerSoft, pressed: '#F9D7D7', fg: 'danger' },
  success: { bg: colors.success, pressed: '#12843C', fg: 'textInverse' },
  outline: { bg: colors.surface, pressed: colors.primarySoft, fg: 'primary', border: colors.primary },
};

// Large touch targets: even the small size is 44 pt.
const heights: Record<Size, number> = { lg: 56, md: 48, sm: 44 };

export function Button({
  title,
  variant = 'primary',
  size = 'lg',
  loading,
  disabled,
  iconLeft,
  left,
  iconRight,
  fullWidth = true,
  style,
  onPress,
  ...rest
}: ButtonProps) {
  const footerPress = useContext(FooterPress);
  const p = palette[variant];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      onPress={(e) => {
        onPress?.(e);
        footerPress?.();
      }}
      style={(state) => {
        const { pressed } = state;
        // Web: a light hover; everywhere: a small press-in.
        const hovered = (state as { hovered?: boolean }).hovered;
        return [
        styles.base,
        {
          height: heights[size],
          paddingHorizontal: size === 'sm' ? space.md : space.xl,
          backgroundColor: pressed ? p.pressed : p.bg,
          borderColor: p.border ?? 'transparent',
          borderWidth: p.border ? 1.5 : 0,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
          opacity: isDisabled && !loading ? 0.45 : 1,
        },
        (variant === 'primary' || variant === 'success') && !isDisabled && !pressed && styles.lift,
        hovered && !pressed && !isDisabled && { opacity: 0.93 },
        pressed && { transform: [{ scale: 0.97 }] },
        style,
      ];
      }}
      {...rest}>
      {loading ? (
        <ActivityIndicator color={variant === 'primary' || variant === 'dark' || variant === 'success' ? '#fff' : colors.primary} />
      ) : (
        <View style={styles.row}>
          {left}
          {iconLeft ? <Icon name={iconLeft} size={size === 'sm' ? 16 : 18} color={p.fg} /> : null}
          <AppText variant={size === 'sm' ? 'smallStrong' : 'bodyStrong'} color={p.fg}>
            {title}
          </AppText>
          {iconRight ? <Icon name={iconRight} size={size === 'sm' ? 16 : 18} color={p.fg} /> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lift: { shadowColor: colors.primary, shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  base: {
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
