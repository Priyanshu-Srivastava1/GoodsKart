import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '@/components/ui';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import type { MapInsets } from './types';

/** Zoom in / out and "my location", floating on the right above any bottom panel. Same on both map engines. */
export function MapControls({ insets, onZoomIn, onZoomOut, onLocate, locating, active }: { insets: MapInsets; onZoomIn: () => void; onZoomOut: () => void; onLocate?: () => void; locating?: boolean; active?: boolean }) {
  const t = useT();
  return (
    <View pointerEvents="box-none" style={[styles.col, { right: insets.right + 12, bottom: insets.bottom + 16 }]}>
      {onLocate ? (
        <Pressable onPress={onLocate} style={[styles.btn, styles.locate, active && styles.locateOn]} accessibilityRole="button" accessibilityLabel={t('locateMe')} accessibilityState={{ selected: !!active }}>
          {locating ? <ActivityIndicator color={active ? '#fff' : colors.primary} /> : <Icon name={active ? 'navigation' : 'crosshair'} color={active ? 'textInverse' : 'primary'} />}
        </Pressable>
      ) : null}
      <View style={styles.zoom}>
        <Pressable onPress={onZoomIn} style={styles.btn} accessibilityRole="button" accessibilityLabel={t('zoomIn')}>
          <Icon name="plus" />
        </Pressable>
        <View style={styles.sep} />
        <Pressable onPress={onZoomOut} style={styles.btn} accessibilityRole="button" accessibilityLabel={t('zoomOut')}>
          <Icon name="minus" />
        </Pressable>
      </View>
    </View>
  );
}

const shadow = { shadowColor: '#0C1B3D', shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 5 };
const styles = StyleSheet.create({
  col: { position: 'absolute', gap: 10, alignItems: 'center', zIndex: 5 },
  btn: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  locate: { backgroundColor: '#fff', borderRadius: 23, ...shadow },
  locateOn: { backgroundColor: colors.primary },
  zoom: { backgroundColor: '#fff', borderRadius: radius.lg, overflow: 'hidden', ...shadow },
  sep: { height: 1, backgroundColor: colors.border },
});
