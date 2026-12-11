import { useRef } from 'react';
import { bearing, metresBetween } from './markers';

/**
 * Direction of travel for a moving truck. Uses the GPS heading when the device reports one; otherwise the bearing
 * between the last two positions once the truck has moved at least 25 m (so GPS jitter does not spin it).
 * Null until a direction is known: the marker is then drawn without a direction.
 */
export function useHeading(pos: { lat: number; lng: number } | null | undefined, gpsHeading?: number | null): number | null {
  const last = useRef<{ lat: number; lng: number } | null>(null);
  const dir = useRef<number | null>(null);
  if (gpsHeading != null && gpsHeading >= 0 && gpsHeading <= 360) {
    dir.current = gpsHeading;
    if (pos) last.current = { lat: pos.lat, lng: pos.lng };
  } else if (pos) {
    if (!last.current) last.current = { lat: pos.lat, lng: pos.lng };
    else if (metresBetween(last.current, pos) >= 25) {
      dir.current = bearing(last.current, pos);
      last.current = { lat: pos.lat, lng: pos.lng };
    }
  }
  return dir.current;
}
