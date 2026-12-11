import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT, type StringKey } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { colors, space } from '@/theme';
import { AppText, Icon, type IconName } from '../ui';

type Item = { name: string; icon: IconName; label: StringKey };
const DRIVER: Item[] = [
  { name: 'home', icon: 'home', label: 'tabHome' },
  { name: 'loads', icon: 'search', label: 'tabFindLoads' },
  { name: 'trips', icon: 'truck', label: 'tabMyTrips' },
  { name: 'profile', icon: 'user', label: 'tabProfile' },
];
const SUPPLIER: Item[] = [
  { name: 'home', icon: 'home', label: 'tabHome' },
  { name: 'post', icon: 'plus-circle', label: 'tabPostGoods' },
  { name: 'bookings', icon: 'list', label: 'tabBookings' },
  { name: 'profile', icon: 'user', label: 'tabProfile' },
];

/** Plain bottom navigation: four big items with icon and label, the active one in blue. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { user } = useAuth();
  const items = user?.role === 'DRIVER' ? DRIVER : SUPPLIER;
  const current = state.routes[state.index]?.name;
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.sm) }]}>
      <View style={styles.inner} accessibilityRole="tablist">
      {items.map((it) => {
        const route = state.routes.find((r) => r.name === it.name);
        if (!route) return null;
        const focused = current === it.name;
        const label = t(it.label);
        return (
          <Pressable
            key={it.name}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
            style={styles.item}>
            <View style={[styles.pill, focused && styles.pillOn]}>
              <Icon name={it.icon} size={22} color={focused ? 'primary' : 'textSubtle'} />
            </View>
            <AppText variant="caption" color={focused ? 'text' : 'textMuted'} style={focused ? styles.labelOn : undefined} numberOfLines={1}>{label}</AppText>
          </Pressable>
        );
      })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: '#EDF1F6',
    paddingTop: space.xs + 2,
    shadowColor: '#0C1B3D',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  pill: { width: 56, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: colors.primarySoft },
  labelOn: { fontWeight: '700' },
  // Same width as the page on a computer screen, so the tabs sit under the content.
  inner: { flexDirection: 'row', width: '100%', maxWidth: 560, alignSelf: 'center' },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 58 },
});
