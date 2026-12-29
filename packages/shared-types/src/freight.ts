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
  WHEEL_6: { perKm: 4_000, minimum: 2_50_000 },
  WHEEL_10: { perKm: 5_500, minimum: 4_00_000 },
  WHEEL_12: { perKm: 6_500, minimum: 5_50_000 },
  WHEEL_14: { perKm: 7_000, minimum: 6_50_000 },
  WHEEL_16: { perKm: 7_500, minimum: 8_00_000 },
  WHEEL_18: { perKm: 8_000, minimum: 8_50_000 },
  WHEEL_22: { perKm: 8_500, minimum: 9_50_000 },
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
  WHEEL_6: 10,
  WHEEL_10: 18,
  WHEEL_12: 25,
  WHEEL_14: 30,
  WHEEL_16: 35,
  WHEEL_18: 36,
  WHEEL_22: 40,
};

/** Is this truck type usually big enough for the weight? */
export const truckFits = (truckType: TruckType, weightTonnes: number): boolean => TRUCK_CAPACITY_TONNES[truckType] >= weightTonnes;

/** The types people pick from today: small trucks by name, everything bigger by its number of wheels. */
export const SELECTABLE_TRUCK_TYPES = [
  'MINI_TRUCK', 'PICKUP_8FT', 'WHEEL_6', 'WHEEL_10', 'WHEEL_12', 'WHEEL_14', 'WHEEL_16', 'WHEEL_18', 'WHEEL_22', 'TANKER',
] as const satisfies readonly TruckType[];

/**
 * Trucks and loads saved before the wheel types keep their old type, so each old type stands for the wheel counts
 * it usually has. The truck's own capacity is still checked against the weight.
 */
const OLD_TYPE_WHEELS: Partial<Record<TruckType, readonly TruckType[]>> = {
  LCV_14FT: ['WHEEL_6'],
  TRUCK_19FT: ['WHEEL_6'],
  TRUCK_32FT: ['WHEEL_6', 'WHEEL_10'],
  TRAILER: ['WHEEL_18', 'WHEEL_22'],
  CONTAINER: ['WHEEL_10', 'WHEEL_18', 'WHEEL_22'],
};

/** Every pair of different types that count as the same truck, in both directions. */
export const EQUIVALENT_TRUCK_TYPES: readonly (readonly [TruckType, TruckType])[] = (
  Object.entries(OLD_TYPE_WHEELS) as [TruckType, readonly TruckType[]][]
).flatMap(([old, wheels]) => wheels.flatMap((w): [TruckType, TruckType][] => [[old, w], [w, old]]));

/** The type itself plus the types that count as the same truck. */
export const matchingTruckTypes = (type: TruckType): TruckType[] => [type, ...EQUIVALENT_TRUCK_TYPES.filter(([a]) => a === type).map(([, b]) => b)];

/** Is this truck what the load asked for? No type on the load means any truck. */
export const truckTypeMatches = (wanted: TruckType | null | undefined, truck: TruckType): boolean => !wanted || matchingTruckTypes(wanted).includes(truck);

/**
 * The smallest truck that carries this weight, for "Any truck" and price estimates. Never a tanker: it only carries
 * liquids, so a supplier has to pick it. The 14 ft truck can no longer be picked, but still prices loads that are too
 * heavy for a pickup and far too light for a full 6 wheeler. Heavier than every type: a 22 wheeler.
 */
export function suggestTruckType(weightTonnes: number): TruckType {
  const types: TruckType[] = ['LCV_14FT', ...SELECTABLE_TRUCK_TYPES.filter((x) => x !== 'TANKER')];
  return types.sort((a, b) => TRUCK_CAPACITY_TONNES[a] - TRUCK_CAPACITY_TONNES[b]).find((x) => truckFits(x, weightTonnes)) ?? 'WHEEL_22';
}
