import { forwardRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { colors, fonts, radius, space } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string;
  hint?: string;
  prefix?: string;
  icon?: IconName;
  optional?: boolean;
}

export const TextField = forwardRef<ComponentRef<typeof TextInput>, TextFieldProps>(function TextField(
  { label, error, hint, prefix, icon, optional, style, onFocus, onBlur, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.primary : colors.borderStrong;
  return (
    <View style={styles.wrap}>
      <AppText variant="smallStrong">
        {label}
        {optional ? <AppText variant="small" color="textSubtle">{'  '}Optional</AppText> : null}
      </AppText>
      <View style={[styles.field, { borderColor }, focused && styles.focused]}>
        {icon ? <Icon name={icon} size={18} color="textSubtle" /> : null}
        {prefix ? (
          <View style={styles.prefix}>
            <AppText variant="bodyStrong">{prefix}</AppText>
          </View>
        ) : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textSubtle}
          style={[styles.input, style]}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          accessibilityLabel={label}
          {...rest}
        />
      </View>
      {error ? (
        <AppText variant="small" color="danger">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="small" color="textMuted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  field: {
    minHeight: 54,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    gap: space.sm,
  },
  focused: { backgroundColor: colors.surface, shadowColor: colors.primary, shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 0 },
  prefix: { paddingRight: space.sm, borderRightWidth: 1, borderRightColor: colors.border, marginRight: space.xs },
  input: { flex: 1, fontFamily: fonts.medium, fontSize: 16, color: colors.text, paddingVertical: 14, outlineStyle: 'none' } as never,
});
