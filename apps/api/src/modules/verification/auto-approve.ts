import type { LicenceRegistryDetails, RegistryCheck, TruckType, VehicleRegistryDetails } from '@goodskart/shared-types';

/**
 * When may a driver or truck be approved without a person? Only on records the driver shared from their own
 * DigiLocker, and only when every rule passes. Anything missing or unknown goes to an admin.
 */
const SOURCE = 'digilocker';

/** Licence classes that cover any goods truck, and those that cover only light ones. */
const ANY_TRUCK = new Set(['TRANS', 'HGMV', 'HGV', 'HMV', 'HTV']);
const LIGHT_TRUCK = new Set(['LMV', 'LMVTR', 'LMVGV', 'LGV', 'MGV', 'MGMV']);
/** Kept well under the 7.5 t gross weight limit of a light vehicle: load capacity, not gross weight, is what we know. */
const LIGHT_MAX_TONNES = 3;

export interface LicenceFacts {
  dlRegistryCheck: RegistryCheck;
  dlRegistrySource: string | null;
  dlRegistryDetails: unknown;
}
export interface TruckFacts {
  registryCheck: RegistryCheck;
  registrySource: string | null;
  registryDetails: unknown;
  truckType: TruckType;
  capacityTonnes: number;
}

/** Today in India as YYYY-MM-DD. */
export const todayInIndia = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

const isActive = (s: string | null | undefined) => (s ?? '').trim().toUpperCase() === 'ACTIVE';
const codes = (l: LicenceRegistryDetails) => l.classes.map((c) => c.code.toUpperCase().replace(/[^A-Z]/g, ''));

/** Why this licence needs a person. Empty = the driver may be verified automatically. */
export function licenceReasons(d: LicenceFacts, today = todayInIndia()): string[] {
  const l = d.dlRegistryDetails as LicenceRegistryDetails | null;
  if (d.dlRegistryCheck !== 'MATCHED' || d.dlRegistrySource !== SOURCE || !l) return ['The driver has not shared the licence from DigiLocker'];
  const out: string[] = [];
  if (l.fullNameMatches !== true) out.push('The name on the licence is not clearly the same as the account name');
  if (!isActive(l.status)) out.push('The licence is not shown as active');
  if (!l.validUpto) out.push('The licence has no expiry date');
  else if (l.validUpto < today) out.push('The licence has expired');
  if (l.transportValidUpto && l.transportValidUpto < today) out.push('The transport part of the licence has expired');
  if (!codes(l).some((c) => ANY_TRUCK.has(c) || LIGHT_TRUCK.has(c))) out.push('The licence has no class for goods vehicles');
  return out;
}

/** Why this truck needs a person. Empty = it may be approved automatically. */
export function truckReasons(v: TruckFacts, d: LicenceFacts, today = todayInIndia()): string[] {
  const r = v.registryDetails as VehicleRegistryDetails | null;
  if (v.registryCheck !== 'MATCHED' || v.registrySource !== SOURCE || !r) return ['The driver has not shared the RC from DigiLocker'];
  const out: string[] = [];
  if (r.fullNameMatches !== true) out.push('The owner on the RC is not clearly the same person as the driver');
  if (!isActive(r.registrationStatus)) out.push('The RC is not shown as active');
  if (!/goods/i.test(r.vehicleClass ?? '')) out.push('The RC does not say it is a goods vehicle');
  if (!r.fitnessValidUpto) out.push('The RC has no fitness date');
  else if (r.fitnessValidUpto < today) out.push('Fitness has expired');
  if (!r.insuranceValidUpto) out.push('The RC has no insurance date');
  else if (r.insuranceValidUpto < today) out.push('Insurance has expired');
  if (v.truckType === 'TANKER') out.push('Tankers are always checked by a person');

  const licence = licenceReasons(d, today);
  if (licence.length) return [...out, ...licence];
  const held = codes(d.dlRegistryDetails as LicenceRegistryDetails);
  if (!held.some((c) => ANY_TRUCK.has(c)) && v.capacityTonnes > LIGHT_MAX_TONNES) out.push('The licence class may not cover a truck of this size');
  return out;
}
