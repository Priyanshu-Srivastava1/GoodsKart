import { useRef, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, fonts, radius, space } from '@/theme';
import { AppText } from './AppText';

/** Six boxes backed by a single hidden input, so SMS autofill (one-time-code) and paste both work. */
export function OtpInput({ value, onChange, length = 6, error }: { value: string; onChange: (v: string) => void; length?: number; error?: boolean }) {
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <Pressable onPress={() => ref.current?.focus()} style={styles.row} accessibilityLabel="One-time code">
      {Array.from({ length }).map((_, i) => {
        const active = i === Math.min(value.length, length - 1);
        return (
          <View
            key={i}
            style={[
              styles.box,
              active && styles.active,
              error && { borderColor: colors.danger },
              !!value[i] && { backgroundColor: colors.surface, borderColor: colors.navy },
            ]}>
            <AppText variant="h1">{value[i] ?? ''}</AppText>
          </View>
        );
      })}
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        // Web: the standard one-time-code hint lets phone browsers offer the code from the SMS.
        autoComplete={(Platform.OS === 'web' ? 'one-time-code' : 'sms-otp') as 'sms-otp'}
        maxLength={length}
        autoFocus
        style={styles.hidden}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  box: {
    flex: 1,
    aspectRatio: 0.9,
    maxWidth: 56,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  active: { borderColor: colors.primary, borderWidth: 2, shadowColor: colors.primary, shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  hidden: { position: 'absolute', opacity: 0, width: 1, height: 1, fontFamily: fonts.regular },
});
