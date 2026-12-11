import { Pressable, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native';
import { colors, radius, shadow, space } from '@/theme';

export interface CardProps extends ViewProps {
  tone?: 'default' | 'dark' | 'primary' | 'highlight';
  padded?: boolean;
  onPress?: () => void;
  style?: ViewStyle | ViewStyle[];
}

export function Card({ tone = 'default', padded = true, onPress, style, children, ...rest }: CardProps) {
  const toneStyle =
    tone === 'dark'
      ? styles.dark
      : tone === 'primary'
        ? styles.primary
        : tone === 'highlight'
          ? styles.highlight
          : styles.default;
  const content = [styles.base, toneStyle, padded && styles.padded, style];
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [content, pressed && { opacity: 0.92, transform: [{ scale: 0.99 }] }]} {...rest}>
        {children}
      </Pressable>
    );
  }
  return (
    <View style={content} {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.xl, borderWidth: 1 },
  padded: { padding: space.lg },
  default: { backgroundColor: colors.surface, borderColor: '#EDF1F6', ...shadow.card },
  highlight: { backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 1.5, ...shadow.card },
  dark: { backgroundColor: colors.navy, borderColor: colors.navy },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary, ...shadow.raised },
});
