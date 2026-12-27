import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { colors, radius, shadow, space, type Tint, tints } from '@/theme';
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
export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[] }) {
  // A white pill slides under the chosen tab.
  const [w, setW] = useState(0);
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useRef(new Animated.Value(idx)).current;
  useEffect(() => {
    Animated.spring(x, { toValue: idx, useNativeDriver: true, friction: 10, tension: 90 }).start();
  }, [idx, x]);
  const seg = w ? (w - 8 - 4 * (options.length - 1)) / options.length : 0;
  return (
    <View style={styles.track} accessibilityRole="tablist" onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {seg ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.segPill, { width: seg, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, seg + 4] }) }] }]}
        />
      ) : null}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={o.label} style={[styles.segBtn, on && !seg && styles.segBtnOn]}>
            <AppText variant={options.length > 2 ? 'smallStrong' : 'bodyStrong'} color={on ? 'text' : 'textMuted'} numberOfLines={1} style={{ flexShrink: 1 }}>{o.label}</AppText>
            {o.count != null ? (
              <View style={[styles.segCount, on && styles.segCountOn]}>
                <AppText variant="caption" color={on ? 'textInverse' : 'textMuted'} style={{ fontWeight: '700' }}>{o.count > 99 ? '99+' : String(o.count)}</AppText>
              </View>
            ) : null}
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
      <AppText variant="caption" style={{ color: tint === 'navy' ? colors.textMuted : c.fg, fontWeight: '600' }}>{label}</AppText>
    </View>
  );
}

/** Big square action tile (Book a Truck / Post Goods). */
export function BigTile({ icon, label, onPress, tone = 'primary' }: { icon: IconName; label: string; onPress: () => void; tone?: 'primary' | 'soft' }) {
  const primary = tone === 'primary';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.tile, primary ? styles.tileP : styles.tileS, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}>
      <View style={styles.tileTop}>
        <View style={[styles.tileIcon, { backgroundColor: primary ? 'rgba(255,255,255,0.14)' : colors.primarySoft }]}>
          <Icon name={icon} size={24} color={primary ? 'textInverse' : 'primary'} />
        </View>
        <View style={[styles.tileArrow, { backgroundColor: primary ? colors.primary : colors.background }]}>
          <Icon name="arrow-up-right" size={16} color={primary ? 'textInverse' : 'text'} />
        </View>
      </View>
      <AppText variant="h3" color={primary ? 'textInverse' : 'text'}>{label}</AppText>
    </Pressable>
  );
}

/** Deep-navy hero panel with a soft blue glow: the top of detail pages (price, route, identity). */
export function HeroCard({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <View style={[styles.hero, style]}>
      <View style={styles.heroGlow} pointerEvents="none" />
      {children}
    </View>
  );
}

/** Small translucent chip for use on a HeroCard. */
export function HeroChip({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={styles.heroChip}>
      <Icon name={icon} size={13} color="accent" />
      <AppText variant="caption" color="textInverse" numberOfLines={1}>{label}</AppText>
    </View>
  );
}

/** Big tappable radio row (one question per screen). */
export function ChoiceRow({ icon, title, subtitle, selected, disabled, onPress }: { icon?: IconName; title: string; subtitle?: string; selected: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="radio" accessibilityState={{ selected, disabled }} accessibilityLabel={title} style={[styles.choice, selected && styles.choiceOn, disabled && { opacity: 0.5 }]}>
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
  segCount: { minWidth: 22, height: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas },
  segCountOn: { backgroundColor: colors.primary },
  hero: { backgroundColor: colors.navy, borderRadius: radius.xl, padding: space.xl, gap: space.md, overflow: 'hidden', ...shadow.float },
  heroGlow: { position: 'absolute', width: 240, height: 240, borderRadius: 120, backgroundColor: colors.primary, opacity: 0.3, right: -100, top: -120 },
  heroChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', maxWidth: '100%' },
  steps: { flexDirection: 'row', gap: 6 },
  seg: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.border },
  segOn: { backgroundColor: colors.primary },
  track: { flexDirection: 'row', backgroundColor: colors.canvas, borderRadius: radius.lg, padding: 4, gap: 4 },
  segBtn: { flex: 1, minHeight: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 6 },
  segPill: { position: 'absolute', left: 4, top: 4, bottom: 4, borderRadius: radius.md, backgroundColor: colors.surface, shadowColor: '#0C1B3D', shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  segBtnOn: { backgroundColor: colors.surface, shadowColor: '#0C1B3D', shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' },
  tile: { flex: 1, minHeight: 132, borderRadius: radius.xl, padding: space.lg, justifyContent: 'space-between', gap: space.md },
  tileP: { backgroundColor: colors.navy, ...shadow.float },
  tileS: { backgroundColor: colors.surface, borderWidth: 1, borderColor: '#EDF1F6', ...shadow.card },
  tileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  tileIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tileArrow: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  choiceOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md, minHeight: 32 },
  stop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  dot: { width: 14, height: 14, borderRadius: 7, marginTop: 5, borderWidth: 3, borderColor: '#fff', shadowColor: '#0C1B3D', shadowOpacity: 0.3, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  line: { width: 2, height: 14, borderRadius: 1, backgroundColor: colors.borderStrong, marginLeft: 6 },
});
