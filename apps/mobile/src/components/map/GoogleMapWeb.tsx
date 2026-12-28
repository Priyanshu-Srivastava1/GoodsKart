/// <reference types="google.maps" />
import { decodePolyline } from '@goodskart/shared-types';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius } from '@/theme';
import { GOOGLE_MAP_ID, INDIA_CENTER } from './config';
import { loadGoogleMaps, onGoogleAuthFailure } from './google-loader';
import { defaultFitKey, fullInsets, glideMs, linesFor, noFitLine, squeeze } from './lines';
import { MapControls } from './MapControls';
import { applyRotation, lineStyle, markerArt } from './markers';
import type { GKMapProps, MapPoint } from './types';

type Marker = google.maps.marker.AdvancedMarkerElement;
interface Kept {
  marker: Marker;
  html: string;
  pos: google.maps.LatLngLiteral;
  anim?: number;
  /** When the marker last got a new position (for the glide time). */
  movedAt?: number;
  click?: () => void;
}

function content(p: MapPoint) {
  const art = markerArt(p);
  const el = document.createElement('div');
  el.innerHTML = art.html;
  // AdvancedMarker anchors at the bottom centre; centre-anchored art is shifted down by half its height.
  if (art.anchor === 'center') el.style.transform = `translateY(${art.height / 2}px)`;
  return { el, art };
}

/**
 * Slide a marker to its new position. The live truck glides for about as long as the gap since its last
 * update (0.8 to 6 s), so with a fix every few seconds it keeps rolling like a cab on Ola instead of jumping.
 */
function slide(k: Kept, to: google.maps.LatLngLiteral) {
  const from = k.pos;
  k.pos = to;
  if (k.anim) cancelAnimationFrame(k.anim);
  const ms = glideMs(k);
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    k.marker.position = { lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t };
    if (t < 1) k.anim = requestAnimationFrame(step);
  };
  k.anim = requestAnimationFrame(step);
}

/**
 * Google Maps JavaScript API map (website). Custom HTML markers (AdvancedMarkerElement), route lines,
 * tap-to-choose, traffic layer, our own zoom / my-location buttons. Calls `onFail` if Google refuses the key.
 */
export function GoogleMapWeb(props: GKMapProps & { onFail: (why: string) => void }) {
  const { points, height = 240, fill, onMapPress, onLocate, locating, locateActive, traffic, onFail, follow } = props;
  const insets = fullInsets(props.insets);
  const el = useRef<HTMLDivElement | null>(null);
  const map = useRef<google.maps.Map | null>(null);
  const markers = useRef(new Map<string, Kept>());
  const polylines = useRef<google.maps.Polyline[]>([]);
  const trafficLayer = useRef<google.maps.TrafficLayer | null>(null);
  const clickRef = useRef(onMapPress);
  clickRef.current = onMapPress;
  const moveRef = useRef(props.onUserMove);
  moveRef.current = props.onUserMove;
  const lastFit = useRef('');
  const [ready, setReady] = useState(false);
  const [sizeTick, setSizeTick] = useState(0);
  const lines = linesFor(props);
  const fitKey = defaultFitKey(props, lines);

  useEffect(() => {
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    const off = onGoogleAuthFailure(() => onFail('AUTH_FAILED'));
    loadGoogleMaps()
      .then((gm) => {
        if (cancelled || !el.current) return;
        const m = new gm.Map(el.current, {
          center: INDIA_CENTER,
          zoom: 5,
          mapId: GOOGLE_MAP_ID,
          disableDefaultUI: true,
          clickableIcons: false,
          gestureHandling: fill ? 'greedy' : 'cooperative',
          keyboardShortcuts: true,
        });
        m.addListener('click', (e: google.maps.MapMouseEvent) => {
          if (e.latLng && clickRef.current) clickRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
        });
        m.addListener('dragstart', () => moveRef.current?.());
        map.current = m;
        setReady(true);
        if (typeof ResizeObserver !== 'undefined') {
          let last = '';
          ro = new ResizeObserver(() => {
            const k = `${el.current?.clientWidth}x${el.current?.clientHeight}`;
            if (k !== last && (el.current?.clientHeight ?? 0) > 0) {
              last = k;
              setSizeTick((n) => n + 1);
            }
          });
          ro.observe(el.current);
        }
      })
      .catch((e: Error) => !cancelled && onFail(e.message));
    return () => {
      cancelled = true;
      ro?.disconnect();
      off();
      markers.current.forEach((k) => {
        if (k.anim) cancelAnimationFrame(k.anim);
        k.marker.map = null;
      });
      markers.current.clear();
      polylines.current.forEach((l) => l.setMap(null));
      polylines.current = [];
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Traffic layer on/off.
  useEffect(() => {
    if (!ready || !map.current) return;
    if (traffic && !trafficLayer.current) trafficLayer.current = new google.maps.TrafficLayer();
    trafficLayer.current?.setMap(traffic ? map.current : null);
  }, [ready, traffic]);

  // Markers: keep one per key, update in place (the truck slides), remove the ones that are gone.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const seen = new Set<string>();
    for (const p of points) {
      seen.add(p.key);
      const { el: node, art } = content(p);
      const pos = { lat: p.lat, lng: p.lng };
      let k = markers.current.get(p.key);
      if (!k) {
        const marker = new google.maps.marker.AdvancedMarkerElement({ map: m, position: pos, content: node, title: p.title ?? '', zIndex: art.z, gmpClickable: !!p.onPress });
        k = { marker, html: art.html, pos };
        markers.current.set(p.key, k);
      } else {
        if (k.html !== art.html) {
          k.marker.content = node;
          k.html = art.html;
        }
        k.marker.zIndex = art.z;
        k.marker.title = p.title ?? '';
        if (p.kind === 'truck') {
          if (k.pos.lat !== pos.lat || k.pos.lng !== pos.lng) slide(k, pos);
        }
        else {
          k.marker.position = pos;
          k.pos = pos;
        }
      }
      applyRotation(k.marker.content as HTMLElement, art.rotate);
      if (k.click) k.marker.removeEventListener('gmp-click', k.click);
      k.click = p.onPress ? () => p.onPress?.() : undefined;
      if (k.click) {
        k.marker.gmpClickable = true;
        k.marker.addEventListener('gmp-click', k.click);
      }
    }
    for (const [key, k] of markers.current) {
      if (!seen.has(key)) {
        if (k.anim) cancelAnimationFrame(k.anim);
        k.marker.map = null;
        markers.current.delete(key);
      }
    }
  }, [ready, points]);

  // Lines.
  const linesKey = lines.map((l) => `${l.key}:${l.kind}:${l.encoded ?? ''}:${l.from?.lat},${l.from?.lng}:${l.to?.lat},${l.to?.lng}`).join('|');
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    polylines.current.forEach((l) => l.setMap(null));
    polylines.current = [];
    // Alternatives under the main route.
    const order = [...lines].sort((a, b) => (a.kind === 'main' ? 1 : 0) - (b.kind === 'main' ? 1 : 0));
    for (const l of order) {
      const path = l.encoded ? decodePolyline(l.encoded) : l.from && l.to ? [l.from, l.to] : [];
      if (path.length < 2) continue;
      const st = lineStyle[l.kind];
      const dashed = st.dashed || !l.encoded;
      const pl = new google.maps.Polyline({
        map: m,
        path,
        strokeColor: st.color,
        strokeOpacity: dashed ? 0 : st.opacity,
        strokeWeight: st.weight,
        clickable: !!l.onPress,
        zIndex: l.kind === 'main' ? 2 : 1,
        icons: dashed ? [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: st.opacity, strokeColor: st.color, scale: 3 }, offset: '0', repeat: '14px' }] : undefined,
      });
      if (l.onPress) pl.addListener('click', () => l.onPress?.());
      polylines.current.push(pl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, linesKey]);

  // Follow mode: keep the camera on the driver / truck; zoom in the first time.
  const followed = useRef(false);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    if (!follow) {
      followed.current = false;
      return;
    }
    if (!followed.current) {
      followed.current = true;
      if ((m.getZoom() ?? 0) < 15) m.setZoom(16);
    }
    // Centre in the part of the map not covered by the floating panels.
    m.panTo(follow);
    const dx = (insets.left - insets.right) / 2;
    const dy = (insets.top - insets.bottom) / 2;
    if (dx || dy) m.panBy(-dx, -dy);
  }, [ready, follow?.lat, follow?.lng, insets.top, insets.bottom, insets.left, insets.right]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fit the view to the places and lines when they change (not while following).
  const insetKey = `${insets.top},${insets.right},${insets.bottom},${insets.left}`;
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || follow) return;
    const key = `${fitKey}|${insetKey}|${sizeTick}`;
    if (key === lastFit.current || !el.current?.clientHeight) return;
    const pts: google.maps.LatLngLiteral[] = points.filter((p) => p.fit !== false).map((p) => ({ lat: p.lat, lng: p.lng }));
    // The road a live truck already covered is drawn but not fitted: the view stays on the truck and what is ahead.
    for (const l of lines) if (l.encoded && !noFitLine(l)) pts.push(...decodePolyline(l.encoded));
    if (!pts.length) return;
    lastFit.current = key;
    const h = el.current?.clientHeight ?? 600;
    const w = el.current?.clientWidth ?? 400;
    const [top, bottom] = squeeze(insets.top + 40, insets.bottom + 40, h);
    const [left, right] = squeeze(insets.left + 40, insets.right + 60, w);
    const pad = { top, right, bottom, left };
    if (pts.length === 1) {
      m.panTo(pts[0]!);
      m.setZoom(14);
      return;
    }
    const b = new google.maps.LatLngBounds();
    pts.forEach((p) => b.extend(p));
    m.fitBounds(b, pad);
    const cap = props.maxFitZoom;
    if (cap != null) google.maps.event.addListenerOnce(m, 'idle', () => { if ((m.getZoom() ?? 0) > cap) m.setZoom(cap); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitKey, insetKey, sizeTick]);

  const zoom = (d: number) => map.current?.setZoom((map.current.getZoom() ?? 5) + d);

  return (
    <View style={fill ? StyleSheet.absoluteFill : [styles.box, { height }]}>
      <div ref={el} style={{ position: 'absolute', inset: 0, background: '#E8EEF8' }} />
      {ready ? <MapControls insets={insets} onZoomIn={() => zoom(1)} onZoomOut={() => zoom(-1)} onLocate={onLocate} locating={locating} active={locateActive} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.xl, backgroundColor: colors.primarySoft, overflow: 'hidden', position: 'relative', zIndex: 0 },
});
