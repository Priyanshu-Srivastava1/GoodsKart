import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '@/i18n';
import { colors, radius, space } from '@/theme';
import type { MapInsets } from './types';

const WIDE = 900;
const PANEL_W = 420;

/**
 * Ola/Uber-style map page: the map fills the screen, a floating panel sits on top (search), and a bottom sheet
 * holds the details and the main button. On a wide screen (laptop) the panel and sheet become one side panel.
 * `map` receives the space the panels cover, so the map never hides pins under them.
 */
export function MapShell({
  map,
  top,
  summary,
  children,
  footer,
}: {
  map: (insets: MapInsets) => ReactNode;
  /** Floating panel at the top (search fields). */
  top?: ReactNode;
  /** Always visible at the top of the sheet, even when it is folded down. */
  summary?: ReactNode;
  /** Sheet body (scrolls). */
  children?: ReactNode;
  /** Pinned at the bottom of the sheet (primary button). */
  footer?: ReactNode;
}) {
  const t = useT();
  const safe = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE;
  const [topH, setTopH] = useState(0);
  const [sheetH, setSheetH] = useState(0);
  const [folded, setFolded] = useState(false);

  const insets: MapInsets = wide ? { top: 0, right: 0, bottom: 0, left: PANEL_W + 32 } : { top: topH ? topH + 12 + safe.top : 0, right: 0, bottom: sheetH, left: 0 };
  const hasBody = !!children;

  if (wide) {
    return (
      <View style={styles.root}>
        <View style={StyleSheet.absoluteFill}>{map(insets)}</View>
        <View style={[styles.side, { top: 16 + safe.top }]}>
          {top ? <View style={styles.sideTop}>{top}</View> : null}
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {summary}
            {children}
          </ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={StyleSheet.absoluteFill}>{map(insets)}</View>
      {top ? (
        <View style={[styles.top, { top: safe.top + 10 }]} onLayout={(e) => setTopH(e.nativeEvent.layout.height)}>
          {top}
        </View>
      ) : null}
      <View style={[styles.sheet, { maxHeight: Math.round(height * 0.46) }]} onLayout={(e) => setSheetH(e.nativeEvent.layout.height)}>
        {hasBody ? (
          <Pressable onPress={() => setFolded(!folded)} style={styles.handleHit} accessibilityRole="button" accessibilityLabel={folded ? t('showDetails') : t('hideDetails')}>
            <View style={styles.handle} />
          </Pressable>
        ) : (
          <View style={{ height: space.md }} />
        )}
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
          {summary}
          {folded ? null : children}
        </ScrollView>
        {footer ? <View style={[styles.footer, { paddingBottom: space.md + safe.bottom }]}>{footer}</View> : null}
      </View>
    </View>
  );
}

const shadow = { shadowColor: '#0B1B3F', shadowOpacity: 0.16, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 8 };
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.primarySoft, overflow: 'hidden' },
  top: { position: 'absolute', left: 12, right: 12, zIndex: 10, backgroundColor: '#fff', borderRadius: radius.xl, padding: space.md, gap: space.sm, ...shadow },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, zIndex: 9, ...shadow },
  handleHit: { alignItems: 'center', paddingTop: 10, paddingBottom: 6 },
  handle: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong },
  body: { paddingHorizontal: space.xl, paddingBottom: space.md, gap: space.md },
  footer: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.md, gap: space.sm, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#fff' },
  side: { position: 'absolute', left: 16, bottom: 16, width: PANEL_W, backgroundColor: '#fff', borderRadius: radius.xxl, zIndex: 10, overflow: 'hidden', ...shadow },
  sideTop: { padding: space.lg, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border, gap: space.sm },
});
