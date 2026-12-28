export type MapPointKind =
  | 'pickup'
  | 'drop'
  /** The live truck on a trip (exact GPS, only for the parties of an active booking). */
  | 'truck'
  /** A free truck shown at its city centre (never its exact position). */
  | 'truckApprox'
  /** "You are here" from the browser/phone GPS. */
  | 'me'
  /** An open load's pickup point (driver map). */
  | 'load'
  /** A load along the driver's way back (return-load layer). */
  | 'returnLoad'
  /** Where the driver's way back ends (home / preferred route end). */
  | 'home';

export interface MapPoint {
  key: string;
  lat: number;
  lng: number;
  kind: MapPointKind;
  title?: string;
  /** Small bubble above the marker, e.g. "6 min", "₹25k", "3". */
  label?: string;
  selected?: boolean;
  /** Direction of travel in degrees (0 = north, clockwise). Trucks with a heading are drawn from above and turn. */
  heading?: number | null;
  /** Dark label bubble (an ETA on a stop, Uber-style) instead of the white one. */
  darkLabel?: boolean;
  /** false = drawn but left out when the map fits its view (far-away context, e.g. the drop while going to pickup). */
  fit?: boolean;
  onPress?: () => void;
}

export interface MapLine {
  key: string;
  /** Google encoded polyline; null draws a dashed straight line from → to. */
  encoded: string | null;
  from?: { lat: number; lng: number };
  to?: { lat: number; lng: number };
  /**
   * main = chosen route (blue), alt = alternative (grey, tap to choose), corridor = return route (violet, dashed),
   * done = road the live truck has already covered (faded grey, under the blue road still ahead),
   * trip = the whole trip shown faintly for context while the truck is on another leg (not fitted).
   */
  kind: 'main' | 'alt' | 'corridor' | 'load' | 'done' | 'trip';
  onPress?: () => void;
}

export interface MapInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface GKMapProps {
  points: MapPoint[];
  /** Google encoded polyline of the road route; null/undefined draws a dashed straight line pickup → drop. */
  polyline?: string | null;
  /** Extra lines (route alternatives, return corridor). When given, `polyline`/`showRoute` are ignored. */
  lines?: MapLine[];
  height?: number;
  /** Draw the pickup → drop line (off for the "available trucks" map). */
  showRoute?: boolean;
  /** Fill the parent (full-screen map pages) instead of a rounded card. */
  fill?: boolean;
  /** Space covered by floating panels, so markers are never fitted underneath them. */
  insets?: Partial<MapInsets>;
  /** Tap on the map (choose pickup/drop on the map). */
  onMapPress?: (p: { lat: number; lng: number }) => void;
  /** Shows the "my location" button. */
  onLocate?: () => void;
  locating?: boolean;
  /** Google traffic layer (Google Maps only). */
  traffic?: boolean;
  /** Keep the camera on this position (driver "follow me", supplier "follow truck"). Fitting is paused while set. */
  follow?: { lat: number; lng: number } | null;
  /** The user dragged the map (screens turn follow off). */
  onUserMove?: () => void;
  /** Highlights the location button (follow is on). */
  locateActive?: boolean;
  /** Re-fit the view when this changes (default: when the set of non-truck places changes). */
  fitKey?: string;
  /** Closest zoom a fit may use (website maps; default 14 on the free map, none on Google). Live tracking zooms in
   * further when the truck is near its stop, like a cab app. */
  maxFitZoom?: number;
}
