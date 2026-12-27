import type { TruckType } from './enums';
import type { Paise } from './models';

/**
 * Indicative per-km freight rates (paise/km) and minimum trip fares by truck type.
 * Assumed market averages for a one-way full truck load including diesel and tolls; drivers can set their own rate.
 */
export const FREIGHT_RATES: Record<TruckType, { perKm: Paise; minimum: Paise }> = {
  MINI_TRUCK: { perKm: 1_800, minimum: 80_000 },
  PICKUP_8FT: { perKm: 2_200, minimum: 1_00_000 },
  LCV_14FT: { perKm: 3_000, minimum: 1_50_000 },
  TRUCK_19FT: { perKm: 4_000, minimum: 2_50_000 },
  TRUCK_32FT: { perKm: 5_500, minimum: 4_00_000 },
  TRAILER: { perKm: 7_500, minimum: 8_00_000 },
  CONTAINER: { perKm: 7_000, minimum: 7_00_000 },
  TANKER: { perKm: 6_500, minimum: 6_00_000 },
};

/** Estimated freight for a trip, rounded to the nearest Rs 100. `ratePerKm` overrides the default (driver's own rate). */
export function estimateFreight(truckType: TruckType, distanceKm: number, ratePerKm?: Paise | null): Paise {
  const r = FREIGHT_RATES[truckType];
  const raw = Math.max(r.minimum, (ratePerKm ?? r.perKm) * distanceKm);
  return Math.round(raw / 10_000) * 10_000;
}

/** Typical capacity in tonnes for each truck type (used when a supplier picks a type but not a capacity). */
export const TRUCK_CAPACITY_TONNES: Record<TruckType, number> = {
  MINI_TRUCK: 1,
  PICKUP_8FT: 1.5,
  LCV_14FT: 4,
  TRUCK_19FT: 9,
  TRUCK_32FT: 16,
  TRAILER: 30,
  CONTAINER: 25,
  TANKER: 20,
};

/** Is this truck type usually big enough for the weight? */
export const truckFits = (truckType: TruckType, weightTonnes: number): boolean => TRUCK_CAPACITY_TONNES[truckType] >= weightTonnes;

/**
 * The smallest truck type that carries this weight, for "Any truck" and price estimates. Never a tanker: it only
 * carries liquids, so a supplier has to pick it. Heavier than every type: a trailer.
 */
export function suggestTruckType(weightTonnes: number): TruckType {
  const types = (Object.keys(TRUCK_CAPACITY_TONNES) as TruckType[]).filter((x) => x !== 'TANKER');
  return types.sort((a, b) => TRUCK_CAPACITY_TONNES[a] - TRUCK_CAPACITY_TONNES[b]).find((x) => truckFits(x, weightTonnes)) ?? 'TRAILER';
}
