import { colors } from '@/theme';
import type { MapPoint } from './types';

/** Marker artwork for the website maps (Google AdvancedMarker content and Leaflet divIcon share it). */

const svg = (paths: string, size = 16, stroke = '#fff') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const TRUCK = '<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>';
const BOX = '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>';
const HOME = '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const bubble = (text: string, dark = false) =>
  `<div style="position:absolute;bottom:100%;left:50%;transform:translate(-50%,-6px);white-space:nowrap;background:${dark ? colors.navy : '#fff'};color:${dark ? '#fff' : colors.navy};font:700 12px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:5px 8px;border-radius:8px;box-shadow:0 2px 8px rgba(12,27,61,.25)">${esc(text)}</div>`;

const circle = (bg: string, inner: string, size: number, selected?: boolean) =>
  `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${bg};border:3px solid #fff;box-shadow:0 2px 8px rgba(12,27,61,.35)${selected ? `,0 0 0 4px ${bg}55` : ''};display:flex;align-items:center;justify-content:center;box-sizing:border-box">${inner}</div>`;

/** Truck seen from above, nose pointing up (north); rotated with the heading. */
const TRUCK_TOP = (bg: string) =>
  `<svg width="30" height="44" viewBox="0 0 30 44" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="13" width="22" height="29" rx="3" fill="${bg}" stroke="#fff" stroke-width="2.5"/><rect x="6" y="2" width="18" height="13" rx="5" fill="#0C1B3F" stroke="#fff" stroke-width="2.5"/><rect x="9" y="5" width="12" height="4" rx="1.5" fill="#9FC0FF"/><line x1="15" y1="18" x2="15" y2="37" stroke="#fff" stroke-opacity=".45" stroke-width="2"/></svg>`;

const PIN = (fill: string) =>
  `<svg width="30" height="40" viewBox="0 0 30 40" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 2px 3px rgba(12,27,61,.35))"><path d="M15 0C6.7 0 0 6.7 0 15c0 10.5 15 25 15 25s15-14.5 15-25C30 6.7 23.3 0 15 0z" fill="${fill}"/><circle cx="15" cy="15" r="6" fill="#fff"/></svg>`;

export interface MarkerArt {
  html: string;
  /** Rotation in degrees for the element marked data-rot (kept out of `html` so a turn animates instead of redrawing). */
  rotate?: number;
  width: number;
  height: number;
  /** Where the coordinate sits: centre of the art, or its bottom tip (pins). */
  anchor: 'center' | 'bottom';
  /** Draw order: trucks and "me" above places. */
  z: number;
}

/** Price pill used for load pins (Figma: "₹12.8k" chips on the map). */
const pricePill = (text: string, bg: string, selected?: boolean) =>
  `<div style="display:inline-flex;align-items:center;justify-content:center;height:30px;padding:0 12px;border-radius:15px;background:${selected ? colors.navy : bg};color:#fff;font:700 13px/1 Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;border:2.5px solid #fff;box-shadow:0 4px 12px rgba(12,27,61,.28)${selected ? `,0 0 0 4px ${bg}40` : ''};white-space:nowrap;box-sizing:border-box">${esc(text)}</div>`;

export function markerArt(p: MapPoint): MarkerArt {
  if ((p.kind === 'load' || p.kind === 'returnLoad') && p.label) {
    const w = Math.max(56, Math.round(p.label.length * 8.2 + 30));
    return {
      html: `<div style="position:relative;width:${w}px;height:30px;display:flex;justify-content:center;cursor:${p.onPress ? 'pointer' : 'default'}">${pricePill(p.label, p.kind === 'load' ? colors.primary : colors.violet, p.selected)}</div>`,
      width: w,
      height: 30,
      anchor: 'center',
      z: p.selected ? 25 : 10,
    };
  }
  const label = p.label ? bubble(p.label, p.kind === 'truck' || !!p.darkLabel) : '';
  const wrap = (inner: string, w: number, h: number, anchor: MarkerArt['anchor'], z: number): MarkerArt => ({
    html: `<div style="position:relative;width:${w}px;height:${h}px;cursor:${p.onPress ? 'pointer' : 'default'}">${label}${inner}</div>`,
    width: w,
    height: h,
    anchor,
    z,
  });
  switch (p.kind) {
    case 'pickup':
      // A labelled pickup (live tracking: "3 min") is a green pin like the drop, drawn above the truck so it stays
      // visible when the truck is right at it.
      if (p.label) return wrap(PIN(colors.success), 30, 40, 'bottom', 45);
      return wrap(`<div style="width:22px;height:22px;border-radius:50%;background:${colors.success};border:5px solid #fff;box-shadow:0 2px 8px rgba(12,27,61,.4);box-sizing:border-box"></div>`, 22, 22, 'center', 20);
    case 'drop':
      return wrap(PIN(colors.danger), 30, 40, 'bottom', p.label && p.darkLabel ? 45 : 20);
    case 'truck': {
      if (p.heading == null) return wrap(circle(colors.primary, svg(TRUCK, 18), 42, p.selected), 42, 42, 'center', 40);
      // Pale halo + top-view truck that turns smoothly with the direction of travel.
      const halo = `<div style="position:absolute;inset:-6px;border-radius:50%;background:rgba(37,99,235,.16);border:1px solid rgba(37,99,235,.38)"></div>`;
      const body = `<div data-rot style="position:absolute;left:7px;top:0;width:30px;height:44px;transition:transform .8s ease;filter:drop-shadow(0 2px 3px rgba(12,27,61,.4))">${TRUCK_TOP(colors.primary)}</div>`;
      return { ...wrap(halo + body, 44, 44, 'center', 40), rotate: p.heading };
    }
    case 'truckApprox':
      return wrap(circle(colors.navy, svg(TRUCK, 15), 34, p.selected), 34, 34, 'center', 15);
    case 'me':
      return wrap(
        `<div style="width:20px;height:20px;border-radius:50%;background:#4285F4;border:3px solid #fff;box-shadow:0 0 0 8px rgba(66,133,244,.2),0 1px 4px rgba(0,0,0,.3);box-sizing:border-box"></div>`,
        20,
        20,
        'center',
        30,
      );
    case 'load':
      return wrap(circle(colors.warning, svg(BOX, 14), 32, p.selected), 32, 32, 'center', p.selected ? 25 : 10);
    case 'returnLoad':
      return wrap(circle(colors.violet, svg(BOX, 14), 32, p.selected), 32, 32, 'center', p.selected ? 25 : 10);
    case 'home':
      return wrap(circle(colors.navy, svg(HOME, 14), 32), 32, 32, 'center', 12);
  }
}

/** Line colours shared by both engines. */
export const lineStyle = {
  main: { color: colors.primary, weight: 6, opacity: 0.9, dashed: false },
  alt: { color: '#8B97B0', weight: 5, opacity: 0.75, dashed: false },
  corridor: { color: colors.violet, weight: 5, opacity: 0.8, dashed: true },
  /** A selected load's pickup → drop (straight, dashed: its road route is planned only when booked). */
  load: { color: colors.warning, weight: 4, opacity: 0.95, dashed: true },
  /** Road the live truck has already covered. */
  done: { color: '#A3ADBF', weight: 5, opacity: 0.85, dashed: false },
  /** The whole trip, faint, while the truck is on another leg. */
  trip: { color: '#8B97B0', weight: 4, opacity: 0.45, dashed: false },
} as const;

/** Apply the art's rotation to a marker element (both engines). */
export function applyRotation(root: HTMLElement | null | undefined, rotate?: number) {
  const r = root?.querySelector<HTMLElement>('[data-rot]');
  if (!r || rotate == null) return;
  // Turn the short way round (350° → 10° is +20°, not -340°): keep a running angle on the element.
  const prev = Number(r.dataset.deg ?? rotate);
  const next = prev + ((((rotate - prev) % 360) + 540) % 360) - 180;
  r.dataset.deg = String(next);
  r.style.transform = `rotate(${Math.round(next)}deg)`;
}

/** Compass bearing a → b in degrees (0 = north). Used when the GPS gives no heading. */
export function bearing(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

/** Metres between two points (haversine). */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
