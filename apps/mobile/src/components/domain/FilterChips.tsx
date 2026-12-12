import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { colors, radius, space } from '@/theme';
import { AppText, Icon, type IconName } from '../ui';

export interface FilterOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

/** Horizontal, scrollable single-select chips for list filters. Tapping the active chip clears it (unless `required`). */
export function FilterChips<T extends string>({ options, value, onChange, required, floating }: { options: FilterOption<T>[]; value: T | undefined; onChange: (v: T | undefined) => void; required?: boolean; /** Sits on the map: soft shadow, no border. */ floating?: boolean }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={[styles.row, floating && styles.rowFloat]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(on && !required ? undefined : o.value)}
            style={[styles.chip, floating && styles.chipFloat, on && styles.on]}>
            {o.icon ? <Icon name={o.icon} size={14} color={on ? 'textInverse' : 'textMuted'} /> : null}
            <AppText variant="smallStrong" color={on ? 'textInverse' : 'text'}>{o.label}</AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 0 },
  row: { gap: space.sm, paddingVertical: 2, alignItems: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md + 2, paddingVertical: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  on: { backgroundColor: colors.navy, borderColor: colors.navy },
  rowFloat: { paddingVertical: 8, paddingHorizontal: 2 },
  chipFloat: { borderColor: 'transparent', minHeight: 40, shadowColor: '#0C1B3D', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
});
