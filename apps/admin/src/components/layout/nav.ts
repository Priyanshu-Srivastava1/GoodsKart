import { Boxes, LayoutGrid, Package, Truck, Building2, ShieldCheck, CreditCard, type LucideIcon } from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  subtitle: string;
}

export const navItems: NavItem[] = [
  { href: '/overview', label: 'Overview', icon: LayoutGrid, subtitle: 'Marketplace health at a glance' },
  { href: '/loads', label: 'Loads', icon: Boxes, subtitle: 'Goods posted to the marketplace' },
  { href: '/bookings', label: 'Bookings', icon: Package, subtitle: 'Every booked trip across India' },
  { href: '/drivers', label: 'Drivers', icon: Truck, subtitle: 'Fleet partners and verification' },
  { href: '/verification', label: 'Verification', icon: ShieldCheck, subtitle: 'Trucks, RC and licence checks' },
  { href: '/suppliers', label: 'Suppliers', icon: Building2, subtitle: 'Shippers and their businesses' },
  { href: '/payments', label: 'Payments', icon: CreditCard, subtitle: 'Razorpay payments and refunds' },
];
