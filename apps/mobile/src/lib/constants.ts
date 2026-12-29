import { SELECTABLE_TRUCK_TYPES, TRUCK_CAPACITY_TONNES, type TruckType } from '@goodskart/shared-types';
import type { IconName } from '@/components/ui';

export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
] as const;

export const GOODS_CATEGORIES: { value: string; label: string; icon: IconName }[] = [
  { value: 'FMCG', label: 'FMCG', icon: 'shopping-bag' },
  { value: 'Agriculture', label: 'Agri produce', icon: 'sun' },
  { value: 'Construction', label: 'Construction', icon: 'tool' },
  { value: 'Textiles', label: 'Textiles', icon: 'layers' },
  { value: 'Electronics', label: 'Electronics', icon: 'cpu' },
  { value: 'Industrial', label: 'Industrial', icon: 'settings' },
  { value: 'Furniture', label: 'Furniture', icon: 'home' },
  { value: 'Other', label: 'Other', icon: 'package' },
];

/** Truck types to pick from. Names come from truckLabel(). */
export const TRUCK_OPTIONS: { value: TruckType; icon: IconName }[] = SELECTABLE_TRUCK_TYPES.map((value) => ({ value, icon: value === 'TANKER' ? 'droplet' : 'truck' }));

/** The same list for a truck already saved: keeps its old type (like "Truck 19 ft") on show until the driver picks the wheels. */
export const truckOptionsFor = (saved: TruckType) => (TRUCK_OPTIONS.some((o) => o.value === saved) ? TRUCK_OPTIONS : [{ value: saved, icon: 'truck' as IconName }, ...TRUCK_OPTIONS]);

/**
 * Usual load capacity (tonnes) per truck type, only to pre-fill the capacity box at sign-up so a driver
 * does not have to type it. Rough typical values, always editable; the driver's own number is what we save.
 */
export const usualCapacity = (type: TruckType) => String(TRUCK_CAPACITY_TONNES[type]);
