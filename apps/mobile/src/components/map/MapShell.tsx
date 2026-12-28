import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '@/i18n';
import { colors, radius, space } from '@/theme';
import { useUnderTopBar } from '@/components/ui';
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
  bareTop = false,
  pinSummary = false,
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
  /** Top items float straight on the map (each has its own white backing) instead of sitting in a white panel. */
  bareTop?: boolean;
  /** Laptop side panel: keep `summary` fixed under the top panel instead of scrolling away with the body. */
  pinSummary?: boolean;
}) {
  const t = useT();
  const rawSafe = useSafeAreaInsets();
  const underBar = useUnderTopBar();
  const safe = underBar ? { ...rawSafe, top: 0 } : rawSafe;
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE;
  const [topH, setTopH] = useState(0);
  const [sheetH, setSheetH] = useState(0);
  // Bottom sheet stops: 0 = peek (status only), 1 = half, 2 = nearly full. Drag the handle or tap it.
  const [summaryH, setSummaryH] = useState(0);
  const [snap, setSnap] = useState(1);
  const stops = useMemo(() => [Math.max(96, summaryH + 40), Math.round(height * 0.5), Math.round(height * 0.82)], [summaryH, height]);
  const sheetMax = useRef(new Animated.Value(Math.round(height * 0.5))).current;
  const snapTo = (i: number) => {
    const n = Math.max(0, Math.min(2, i));
    setSnap(n);
    Animated.spring(sheetMax, { toValue: stops[n]!, useNativeDriver: false, friction: 9, tension: 70 }).start();
  };
  useEffect(() => {
    Animated.spring(sheetMax, { toValue: stops[snap]!, useNativeDriver: false, friction: 9, tension: 70 }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stops]);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 6,
        onPanResponderRelease: (_e, g) => {
          if (g.dy < -30) snapTo(snap + (g.dy < -180 ? 2 : 1));
          else if (g.dy > 30) snapTo(snap - (g.dy > 180 ? 2 : 1));
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snap, stops],
  );

  const insets: MapInsets = wide ? { top: 0, right: 0, bottom: 0, left: PANEL_W + 32 } : { top: topH ? topH + 12 + safe.top : 0, right: 0, bottom: sheetH, left: 0 };
  const hasBody = !!children;

  if (wide) {
    return (
      <View style={styles.root}>
        <View style={StyleSheet.absoluteFill}>{map(insets)}</View>
        <View style={[styles.side, { top: 16 + safe.top }]}>
          {top ? <View style={styles.sideTop}>{top}</View> : null}
          {pinSummary && summary ? <View style={styles.sideSummary}>{summary}</View> : null}
          <ScrollView contentContainerStyle={[styles.body, pinSummary && { paddingTop: space.md }]} keyboardShouldPersistTaps="handled">
            {pinSummary ? null : summary}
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
        <View style={[styles.top, bareTop && styles.topBare, { top: safe.top + 10 }]} onLayout={(e) => setTopH(e.nativeEvent.layout.height)}>
          {top}
        </View>
      ) : null}
      <Animated.View style={[styles.sheet, { maxHeight: hasBody ? sheetMax : Math.round(height * 0.46) }]} onLayout={(e) => setSheetH(e.nativeEvent.layout.height)}>
        {hasBody ? (
          <View {...pan.panHandlers}>
            <Pressable onPress={() => snapTo(snap === 2 ? 1 : snap + 1)} style={styles.handleHit} accessibilityRole="button" accessibilityLabel={snap === 0 ? t('showDetails') : t('hideDetails')}>
              <View style={styles.handle} />
            </Pressable>
          </View>
        ) : (
          <View style={{ height: space.md }} />
        )}
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }} scrollEnabled={snap > 0}>
          <View onLayout={(e) => setSummaryH(e.nativeEvent.layout.height)} style={{ gap: space.md }}>{summary}</View>
          {children}
        </ScrollView>
        {footer ? <View style={[styles.footer, { paddingBottom: space.md + safe.bottom }]}>{footer}</View> : null}
      </Animated.View>
    </View>
  );
}

const shadow = { shadowColor: '#0C1B3D', shadowOpacity: 0.14, shadowRadius: 24, shadowOffset: { width: 0, height: 6 }, elevation: 10 };
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#E9EEF5', overflow: 'hidden' },
  top: { position: 'absolute', left: 12, right: 12, zIndex: 10, backgroundColor: '#fff', borderRadius: radius.xxl - 4, padding: space.sm + 2, gap: space.sm, ...shadow },
  topBare: { backgroundColor: 'transparent', padding: 0, shadowOpacity: 0, elevation: 0 },
  sheet: { position: 'absolute', left: 10, right: 10, bottom: 10, backgroundColor: '#fff', borderRadius: radius.xxl, overflow: 'hidden', zIndex: 9, ...shadow },
  handleHit: { alignItems: 'center', paddingTop: 10, paddingBottom: 6 },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong },
  body: { paddingHorizontal: space.xl, paddingBottom: space.md, gap: space.md },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.md, gap: space.sm, borderTopWidth: 1, borderTopColor: '#EDF1F6', backgroundColor: '#fff' },
  side: { position: 'absolute', left: 16, bottom: 16, width: PANEL_W, backgroundColor: '#fff', borderRadius: radius.xxl, zIndex: 10, overflow: 'hidden', ...shadow },
  sideTop: { padding: space.lg, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: '#EDF1F6', gap: space.sm },
  sideSummary: { paddingHorizontal: space.xl, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: '#EDF1F6', gap: space.md },
});
