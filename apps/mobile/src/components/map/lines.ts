import type { GKMapProps, MapInsets, MapLine } from './types';

/** The lines to draw: explicit `lines`, else the classic pickup → drop route from `polyline`. */
export function linesFor({ lines, points, polyline, showRoute = true }: Pick<GKMapProps, 'lines' | 'points' | 'polyline' | 'showRoute'>): MapLine[] {
  if (lines) return lines;
  const pickup = points.find((p) => p.kind === 'pickup');
  const drop = points.find((p) => p.kind === 'drop');
  if (!showRoute || !pickup || !drop) return [];
  return [{ key: 'route', kind: 'main', encoded: polyline ?? null, from: pickup, to: drop }];
}

export const fullInsets = (i?: Partial<MapInsets>): MapInsets => ({ top: i?.top ?? 0, right: i?.right ?? 0, bottom: i?.bottom ?? 0, left: i?.left ?? 0 });

/** Default re-fit key: the set of places (moving trucks and "me" don't yank the view) plus the drawn lines. */
export const defaultFitKey = (p: GKMapProps, lines: MapLine[]) =>
  p.fitKey ??
  p.points
    .filter((x) => x.kind !== 'truck' && x.kind !== 'me' && x.fit !== false)
    .map((x) => `${x.key}:${x.lat.toFixed(3)},${x.lng.toFixed(3)}`)
    .join('|') + `|${lines.map((l) => `${l.key}:${l.encoded?.length ?? 0}`).join(',')}`;

/** Lines drawn for context only (not fitted into the view). */
export const noFitLine = (l: MapLine) => l.kind === 'done' || l.kind === 'trip';

/** Shrink two paddings so at least `min` px of the map stays free to fit the pins into. */
export function squeeze(a: number, b: number, size: number, min = 140): [number, number] {
  const room = size - min;
  if (size <= 0 || a + b <= room) return [a, b];
  const k = Math.max(0, room) / (a + b);
  return [Math.round(a * k), Math.round(b * k)];
}

/**
 * How long the live truck should glide to its new position: about the time since its previous update,
 * between 0.8 s and 6 s (a long gap = the phone was asleep; don't crawl for minutes). Updates `movedAt`.
 */
export function glideMs(k: { movedAt?: number }) {
  const now = Date.now();
  const gap = k.movedAt ? now - k.movedAt : 1000;
  k.movedAt = now;
  return Math.min(6000, Math.max(800, gap * 0.9));
}
