import { decodePolyline } from '@goodskart/shared-types';
import { useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { AppText, Icon, type IconName } from '@/components/ui';
import { colors, radius } from '@/theme';
import { defaultFitKey, fullInsets, linesFor, noFitLine } from './lines';
import { MapControls } from './MapControls';
import { lineStyle } from './markers';
import type { GKMapProps, MapPoint } from './types';

/**
 * Native map (react-native-maps), for the phone app later. Expo Go: Apple Maps on iOS, Google Maps on Android.
 * A dev/store build uses Google Maps with GOOGLE_MAPS_ANDROID_KEY / GOOGLE_MAPS_IOS_KEY (see app.config.js).
 */
const useGoogleOnIos = process.env.EXPO_PUBLIC_IOS_GOOGLE_MAPS === '1';

const round: Partial<Record<MapPoint['kind'], { bg: string; icon: IconName; size: number }>> = {
  truck: { bg: colors.primary, icon: 'truck', size: 38 },
  truckApprox: { bg: colors.navy, icon: 'truck', size: 32 },
  load: { bg: colors.warning, icon: 'package', size: 30 },
  returnLoad: { bg: colors.violet, icon: 'package', size: 30 },
  home: { bg: colors.navy, icon: 'home', size: 30 },
};

export function GKMap(props: GKMapProps) {
  const { points, height = 240, fill, onMapPress, onLocate, locating } = props;
  const insets = fullInsets(props.insets);
  const ref = useRef<MapView>(null);
  const lines = linesFor(props);
  const drawn = useMemo(
    () =>
      lines.flatMap((l) => {
        const coords = l.encoded ? decodePolyline(l.encoded) : l.from && l.to ? [l.from, l.to] : [];
        return coords.length > 1 ? [{ l, coords: coords.map((p) => ({ latitude: p.lat, longitude: p.lng })) }] : [];
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lines.map((l) => `${l.key}${l.kind}${l.encoded}${l.from?.lat}${l.to?.lat}`).join('|')],
  );

  const fitKey = defaultFitKey(props, lines);
  useEffect(() => {
    const coords = [...points.filter((p) => p.fit !== false).map((p) => ({ latitude: p.lat, longitude: p.lng })), ...drawn.flatMap((d) => (d.l.encoded && !noFitLine(d.l) ? d.coords : []))];
    if (!coords.length) return;
    const t = setTimeout(() => ref.current?.fitToCoordinates(coords, { edgePadding: { top: insets.top + 60, right: insets.right + 60, bottom: insets.bottom + 50, left: insets.left + 50 }, animated: true }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, insets.top, insets.bottom]);

  const zoom = async (d: number) => {
    const cam = await ref.current?.getCamera();
    if (cam?.zoom != null) ref.current?.animateCamera({ zoom: cam.zoom + d });
  };

  const first = points[0];
  return (
    <View style={fill ? StyleSheet.absoluteFill : [styles.wrap, { height }]}>
      <MapView
        ref={ref}
        style={StyleSheet.absoluteFill}
        provider={Platform.OS === 'android' || useGoogleOnIos ? PROVIDER_GOOGLE : undefined}
        initialRegion={first ? { latitude: first.lat, longitude: first.lng, latitudeDelta: 2, longitudeDelta: 2 } : { latitude: 20.6, longitude: 78.9, latitudeDelta: 20, longitudeDelta: 20 }}
        toolbarEnabled={false}
        showsPointsOfInterests={false}
        showsTraffic={!!props.traffic}
        onPress={onMapPress ? (e) => onMapPress({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude }) : undefined}
      >
        {drawn.map(({ l, coords }) => (
          <Polyline key={l.key} coordinates={coords} strokeColor={lineStyle[l.kind].color} strokeWidth={lineStyle[l.kind].weight - 1} lineDashPattern={lineStyle[l.kind].dashed || !l.encoded ? [12, 8] : undefined} tappable={!!l.onPress} onPress={l.onPress} zIndex={l.kind === 'main' ? 2 : 1} />
        ))}
        {points.map((p) => {
          if ((p.kind === 'load' || p.kind === 'returnLoad') && p.label) {
            // Price pill (₹12.8k), navy when selected. Key includes the selection so the static marker redraws.
            return (
              <Marker key={`${p.key}:${p.selected ? 1 : 0}`} coordinate={{ latitude: p.lat, longitude: p.lng }} title={p.title} onPress={p.onPress} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} zIndex={p.selected ? 25 : 10}>
                <View style={[styles.pill, { backgroundColor: p.selected ? colors.navy : p.kind === 'load' ? colors.primary : colors.violet }]}>
                  <AppText variant="caption" color="textInverse" style={{ fontWeight: '700' }}>{p.label}</AppText>
                </View>
              </Marker>
            );
          }
          const r = round[p.kind];
          if (r) {
            return (
              <Marker key={p.key} coordinate={{ latitude: p.lat, longitude: p.lng }} title={p.title} onPress={p.onPress} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
                <View style={{ alignItems: 'center' }}>
                  {p.label ? <View style={styles.bubble}><AppText variant="caption" style={{ fontWeight: '700' }}>{p.label}</AppText></View> : null}
                  <View style={[styles.round, { width: r.size, height: r.size, borderRadius: r.size / 2, backgroundColor: r.bg }]}>
                    <Icon name={r.icon} size={r.size / 2.3} color="textInverse" />
                  </View>
                </View>
              </Marker>
            );
          }
          if (p.kind === 'me') {
            return (
              <Marker key={p.key} coordinate={{ latitude: p.lat, longitude: p.lng }} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
                <View style={styles.me} />
              </Marker>
            );
          }
          return <Marker key={p.key} coordinate={{ latitude: p.lat, longitude: p.lng }} title={p.title} onPress={p.onPress} pinColor={p.kind === 'pickup' ? colors.success : colors.danger} />;
        })}
      </MapView>
      {fill ? <MapControls insets={insets} onZoomIn={() => zoom(1)} onZoomOut={() => zoom(-1)} onLocate={onLocate} locating={locating} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: '#EEF3FF' },
  round: { alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#fff' },
  bubble: { backgroundColor: '#fff', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3, marginBottom: 4 },
  pill: { height: 30, paddingHorizontal: 12, borderRadius: 15, borderWidth: 2.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  me: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#4285F4', borderWidth: 3, borderColor: '#fff' },
});
