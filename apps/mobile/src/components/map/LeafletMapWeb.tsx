import { decodePolyline } from '@goodskart/shared-types';
import L from 'leaflet';
import './leaflet.css';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius } from '@/theme';
import { INDIA_BOUNDS, INDIA_CENTER } from './config';
import { defaultFitKey, glideMs, fullInsets, linesFor, noFitLine, squeeze } from './lines';
import { MapControls } from './MapControls';
import { applyRotation, lineStyle, markerArt } from './markers';
import type { GKMapProps } from './types';

/**
 * Free website map: Leaflet + OpenStreetMap tiles (used when no Google browser key is set, or Google refused it).
 * For a busy live site set EXPO_PUBLIC_MAP_TILE_URL (and EXPO_PUBLIC_MAP_TILE_ATTRIBUTION) to a paid tile provider.
 */
const TILE_URL = process.env.EXPO_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION = process.env.EXPO_PUBLIC_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export function LeafletMapWeb(props: GKMapProps) {
  const { points, height = 240, fill, onMapPress, onLocate, locating, locateActive, follow } = props;
  const insets = fullInsets(props.insets);
  const el = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const lastFit = useRef('');
  const clickRef = useRef(onMapPress);
  clickRef.current = onMapPress;
  const moveRef = useRef(props.onUserMove);
  moveRef.current = props.onUserMove;
  /** Markers kept by key so a moving truck slides and turns instead of being redrawn. */
  const kept = useRef(new Map<string, { mk: L.Marker; html: string; pos: L.LatLngTuple; anim?: number; movedAt?: number; z: number }>());
  const lines = linesFor(props);
  /** Bumped when the map box changes size, so the view is fitted again for the real size. */
  const [sizeTick, setSizeTick] = useState(0);
  const fitKey = defaultFitKey(props, lines);

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: !!fill }).setView([INDIA_CENTER.lat, INDIA_CENTER.lng], 5);
    m.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => clickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    m.on('dragstart', () => moveRef.current?.());
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    // React Native Web may lay the container out after mount, and full-screen pages resize: keep re-measuring.
    let last = '';
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            m.invalidateSize();
            const sz = m.getSize();
            const k = `${sz.x}x${sz.y}`;
            if (k !== last && sz.y > 0) {
              last = k;
              setSizeTick((n) => n + 1);
            }
          })
        : null;
    ro?.observe(el.current);
    const t = setTimeout(() => m.invalidateSize(), 50);
    return () => {
      clearTimeout(t);
      ro?.disconnect();
      kept.current.forEach((k) => k.anim && cancelAnimationFrame(k.anim));
      kept.current.clear();
      m.remove();
      map.current = null;
      layer.current = null;
      lastFit.current = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const insetKey = `${insets.top},${insets.right},${insets.bottom},${insets.left}`;
  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    const bounds: L.LatLngExpression[] = points.filter((p) => p.fit !== false).map((p) => [p.lat, p.lng]);
    const order = [...lines].sort((a, b) => (a.kind === 'main' ? 1 : 0) - (b.kind === 'main' ? 1 : 0));
    for (const l of order) {
      const path = l.encoded ? decodePolyline(l.encoded).map((p) => [p.lat, p.lng] as L.LatLngTuple) : l.from && l.to ? ([[l.from.lat, l.from.lng], [l.to.lat, l.to.lng]] as L.LatLngTuple[]) : [];
      if (path.length < 2) continue;
      const st = lineStyle[l.kind];
      const pl = L.polyline(path, { color: st.color, weight: st.weight, opacity: st.opacity, dashArray: st.dashed || !l.encoded ? '10 8' : undefined }).addTo(g);
      if (l.onPress) pl.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        l.onPress?.();
      });
      // The road a live truck already covered is drawn but not fitted: the view stays on the truck and what is ahead.
      if (l.encoded && !noFitLine(l)) bounds.push(...path);
    }
    const seen = new Set<string>();
    for (const p of points) {
      seen.add(p.key);
      const art = markerArt(p);
      const pos: L.LatLngTuple = [p.lat, p.lng];
      let k = kept.current.get(p.key);
      if (!k || k.html !== art.html || k.z !== art.z) {
        if (k) {
          if (k.anim) cancelAnimationFrame(k.anim);
          k.mk.remove();
        }
        const icon = L.divIcon({ className: '', html: art.html, iconSize: [art.width, art.height], iconAnchor: art.anchor === 'center' ? [art.width / 2, art.height / 2] : [art.width / 2, art.height] });
        const mk = L.marker(k ? k.pos : pos, { icon, title: p.title, keyboard: !!p.onPress, zIndexOffset: art.z * 10 }).addTo(m);
        k = { mk, html: art.html, pos: k ? k.pos : pos, z: art.z, movedAt: k?.movedAt };
        kept.current.set(p.key, k);
      }
      k.mk.off('click');
      if (p.onPress) k.mk.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        p.onPress?.();
      });
      applyRotation(k.mk.getElement(), art.rotate);
      const from = k.pos;
      if (from[0] !== pos[0] || from[1] !== pos[1]) {
        k.pos = pos;
        if (k.anim) cancelAnimationFrame(k.anim);
        if (p.kind === 'truck') {
          // Glide the live truck for about the gap between GPS updates, so it keeps moving instead of jumping.
          const ms = glideMs(k);
          const start = performance.now();
          const kk = k;
          const step = (now: number) => {
            const t = Math.min(1, (now - start) / ms);
            kk.mk.setLatLng([from[0] + (pos[0] - from[0]) * t, from[1] + (pos[1] - from[1]) * t]);
            if (t < 1) kk.anim = requestAnimationFrame(step);
          };
          k.anim = requestAnimationFrame(step);
        } else k.mk.setLatLng(pos);
      }
    }
    for (const [key, k] of kept.current) {
      if (!seen.has(key)) {
        if (k.anim) cancelAnimationFrame(k.anim);
        k.mk.remove();
        kept.current.delete(key);
      }
    }
    m.invalidateSize();
    const key = `${fitKey}|${insetKey}|${sizeTick}`;
    if (!follow && key !== lastFit.current && m.getSize().y > 0) {
      lastFit.current = key;
      const size = m.getSize();
      const [top, bottom] = squeeze(insets.top + 36, insets.bottom + 36, size.y);
      const [left, right] = squeeze(insets.left + 36, insets.right + 60, size.x);
      const pad = { paddingTopLeft: [left, top] as L.PointTuple, paddingBottomRight: [right, bottom] as L.PointTuple };
      if (bounds.length === 1) m.setView(bounds[0]!, 13, { animate: false });
      else if (bounds.length) m.fitBounds(L.latLngBounds(bounds), { ...pad, maxZoom: props.maxFitZoom ?? 14, animate: false });
      // Nothing chosen yet: all of India in the part of the map the panels leave free (on a narrow screen the
      // search panel covers the middle, and India was hidden behind it).
      else m.fitBounds(L.latLngBounds(INDIA_BOUNDS), { ...pad, animate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, lines, fitKey, insetKey, sizeTick]);

  // Follow mode: keep the camera on the driver / truck.
  const followed = useRef(false);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!follow) {
      followed.current = false;
      return;
    }
    const z = followed.current ? m.getZoom() : Math.max(m.getZoom(), 16);
    followed.current = true;
    // Centre in the part of the map not covered by the floating panels.
    const pt = m.project([follow.lat, follow.lng], z).subtract([(insets.left - insets.right) / 2, (insets.top - insets.bottom) / 2]);
    m.setView(m.unproject(pt, z), z, { animate: true });
  }, [follow?.lat, follow?.lng, insets.top, insets.bottom, insets.left, insets.right]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={fill ? StyleSheet.absoluteFill : [styles.box, { height }]}>
      {/* Leaflet stacks its tiles at z-index 200-800. zIndex 0 keeps them inside this box, under the zoom buttons. */}
      <div ref={el} style={{ position: 'absolute', inset: 0, zIndex: 0 }} />
      <MapControls insets={insets} onZoomIn={() => map.current?.zoomIn()} onZoomOut={() => map.current?.zoomOut()} onLocate={onLocate} locating={locating} active={locateActive} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.xl, backgroundColor: colors.primarySoft, overflow: 'hidden', position: 'relative', zIndex: 0 },
});
