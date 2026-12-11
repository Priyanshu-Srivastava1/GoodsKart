import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, space, type Tint, tints } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

/** Segmented progress bar for step-by-step flows ("Step 2 of 4"). */
export function StepBar({ step, total, label }: { step: number; total: number; label?: string }) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.steps} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: total, now: step }}>
        {Array.from({ length: total }).map((_, i) => (
          <View key={i} style={[styles.seg, i < step && styles.segOn]} />
        ))}
      </View>
      {label ? <AppText variant="caption" color="textMuted" align="right">{label}</AppText> : null}
    </View>
  );
}

/** Two or three big tabs inside a grey track (Active / Past). */
export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <View style={styles.track} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={o.label} style={[styles.segBtn, on && styles.segBtnOn]}>
            <AppText variant="bodyStrong" color={on ? 'primary' : 'textMuted'} numberOfLines={1}>{o.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Small coloured status label. */
export function StatusPill({ label, tint = 'blue' }: { label: string; tint?: Tint }) {
  const c = tints[tint];
  return (
    <View style={[styles.pill, { backgroundColor: tint === 'navy' ? colors.canvas : c.bg }]}>
      <AppText variant="caption" style={{ color: tint === 'navy' ? colors.textMuted : c.fg }}>{label}</AppText>
    </View>
  );
}

/** Big square action tile (Book a Truck / Post Goods). */
export function BigTile({ icon, label, onPress, tone = 'primary' }: { icon: IconName; label: string; onPress: () => void; tone?: 'primary' | 'soft' }) {
  const primary = tone === 'primary';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.tile, primary ? styles.tileP : styles.tileS, pressed && { opacity: 0.85 }]}>
      <Icon name={icon} size={30} color={primary ? 'textInverse' : 'primary'} />
      <AppText variant="h3" color={primary ? 'textInverse' : 'text'}>{label}</AppText>
    </Pressable>
  );
}

/** Big tappable radio row (one question per screen). */
export function ChoiceRow({ icon, title, subtitle, selected, onPress }: { icon?: IconName; title: string; subtitle?: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={title} style={[styles.choice, selected && styles.choiceOn]}>
      {icon ? <Icon name={icon} size={22} color={selected ? 'primary' : 'textMuted'} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong">{title}</AppText>
        {subtitle ? <AppText variant="small" color="textMuted">{subtitle}</AppText> : null}
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
    </Pressable>
  );
}

/** Label + value line used in summaries. */
export function KeyValue({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <View style={styles.kv}>
      <AppText variant="body" color="textMuted">{label}</AppText>
      {typeof value === 'string' ? <AppText variant={strong ? 'h2' : 'bodyStrong'} style={{ flexShrink: 1, textAlign: 'right' }}>{value}</AppText> : value}
    </View>
  );
}

/** Route with dots: From ● … ● To, stacked (easier to read than side by side). */
export function RouteStack({ from, to, fromSub, toSub }: { from: string; to: string; fromSub?: string; toSub?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.stop}>
        <View style={[styles.dot, { backgroundColor: colors.success }]} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">{from}</AppText>
          {fromSub ? <AppText variant="caption" color="textMuted">{fromSub}</AppText> : null}
        </View>
      </View>
      <View style={styles.line} />
      <View style={styles.stop}>
        <View style={[styles.dot, { backgroundColor: colors.danger }]} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">{to}</AppText>
          {toSub ? <AppText variant="caption" color="textMuted">{toSub}</AppText> : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { flexDirection: 'row', gap: 6 },
  seg: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.border },
  segOn: { backgroundColor: colors.primary },
  track: { flexDirection: 'row', backgroundColor: colors.canvas, borderRadius: radius.lg, padding: 4, gap: 4 },
  segBtn: { flex: 1, minHeight: 46, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  segBtnOn: { backgroundColor: colors.surface, shadowColor: '#0B1B3F', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' },
  tile: { flex: 1, minHeight: 120, borderRadius: radius.xl, padding: space.lg, justifyContent: 'space-between' },
  tileP: { backgroundColor: colors.primary },
  tileS: { backgroundColor: colors.primarySoft },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  choiceOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md, minHeight: 32 },
  stop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  dot: { width: 12, height: 12, borderRadius: 6, marginTop: 6 },
  line: { width: 2, height: 14, backgroundColor: colors.border, marginLeft: 5 },
});
