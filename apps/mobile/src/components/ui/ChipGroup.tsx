import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { AppText } from './AppText';
import { useErrorSpot } from './error-spots';
import { Icon, type IconName } from './Icon';

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

export function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  error,
}: {
  label?: string;
  options: ChipOption<T>[];
  value: T | undefined;
  onChange: (v: T) => void;
  error?: string;
}) {
  const spot = useErrorSpot(!!error);
  return (
    <View ref={spot} style={{ gap: space.sm }}>
      {label ? <AppText variant="smallStrong">{label}</AppText> : null}
      <View style={styles.wrap}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={o.value}
              onPress={() => onChange(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={[styles.chip, selected && styles.selected]}>
              {o.icon ? <Icon name={o.icon} size={14} color={selected ? 'primary' : 'textMuted'} /> : null}
              <AppText variant="smallStrong" color={selected ? 'primary' : 'text'}>
                {o.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      {error ? <AppText variant="small" color="danger">{error}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md + 2,
    paddingVertical: space.sm + 2,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});
