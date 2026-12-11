import type { TruckType } from '@goodskart/shared-types';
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

export const TRUCK_OPTIONS: { value: TruckType; label: string; icon: IconName }[] = [
  { value: 'MINI_TRUCK', label: 'Mini truck', icon: 'truck' },
  { value: 'PICKUP_8FT', label: 'Pickup 8 ft', icon: 'truck' },
  { value: 'LCV_14FT', label: 'LCV 14 ft', icon: 'truck' },
  { value: 'TRUCK_19FT', label: 'Truck 19 ft', icon: 'truck' },
  { value: 'TRUCK_32FT', label: 'Truck 32 ft', icon: 'truck' },
  { value: 'TRAILER', label: 'Trailer', icon: 'truck' },
  { value: 'CONTAINER', label: 'Container', icon: 'box' },
  { value: 'TANKER', label: 'Tanker', icon: 'droplet' },
];

/**
 * Usual load capacity (tonnes) per truck type, only to pre-fill the capacity box at sign-up so a driver
 * does not have to type it. Rough typical values, always editable; the driver's own number is what we save.
 */
export const USUAL_CAPACITY_T: Record<TruckType, string> = {
  MINI_TRUCK: '1',
  PICKUP_8FT: '1.5',
  LCV_14FT: '4',
  TRUCK_19FT: '9',
  TRUCK_32FT: '16',
  TRAILER: '25',
  CONTAINER: '18',
  TANKER: '20',
};
