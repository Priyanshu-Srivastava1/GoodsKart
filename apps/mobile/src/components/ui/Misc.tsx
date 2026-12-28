import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, space, type Tint, tints } from '@/theme';
import { AppText } from './AppText';
import { useErrorSpot } from './error-spots';
import { Icon, type IconName } from './Icon';

export function Banner({ icon, tint = 'amber', title, message, failed = false }: { icon: IconName; tint?: Tint; title: string; message?: string; /** Something the person just did went wrong: the page scrolls to it. */ failed?: boolean }) {
  const t = tints[tint];
  const spot = useErrorSpot(failed);
  return (
    <View ref={spot} style={[styles.banner, { backgroundColor: t.bg }]}>
      <Icon name={icon} size={18} color={tint === 'amber' ? 'warning' : tint === 'green' ? 'success' : tint === 'red' ? 'danger' : 'primary'} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="smallStrong">{title}</AppText>
        {message ? <AppText variant="small" color="textMuted">{message}</AppText> : null}
      </View>
    </View>
  );
}

export function Checkbox({ checked, onChange, label, error }: { checked: boolean; onChange: (v: boolean) => void; label: string; error?: string }) {
  const spot = useErrorSpot(!!error);
  return (
    <View ref={spot} style={{ gap: space.xs }}>
      <Pressable
        onPress={() => onChange(!checked)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        style={styles.checkRow}>
        <View style={[styles.box, checked && styles.boxOn, !!error && { borderColor: colors.danger }]}>
          {checked ? <Icon name="check" size={14} color="textInverse" /> : null}
        </View>
        <AppText variant="small" color="textMuted" style={{ flex: 1 }}>{label}</AppText>
      </Pressable>
      {error ? <AppText variant="small" color="danger">{error}</AppText> : null}
    </View>
  );
}

export function StepIndicator({ step, total, label }: { step: number; total: number; label?: string }) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {Array.from({ length: total }).map((_, i) => (
          <View key={i} style={[styles.step, { backgroundColor: i < step ? colors.primary : colors.border }]} />
        ))}
      </View>
      {label ? <AppText variant="caption" color="textMuted">{`Step ${step} of ${total} · ${label}`}</AppText> : null}
    </View>
  );
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />;
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', gap: space.md, padding: space.md + 2, borderRadius: radius.lg, alignItems: 'flex-start', borderWidth: 1, borderColor: 'rgba(12,27,61,0.06)' },
  checkRow: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  step: { flex: 1, height: 4, borderRadius: 2 },
});
