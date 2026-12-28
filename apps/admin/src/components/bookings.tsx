import {
  bookingStatusLabel,
  formatINR,
  isFareDue,
  truckTypeLabel,
  type Booking,
  type BookingStatus,
  type KycStatus,
} from '@goodskart/shared-types';
import { kycStatusLabel } from '@goodskart/shared-types';
import { Badge, type Column, type Tone } from './ui';

export const bookingTone: Record<BookingStatus, Tone> = {
  REQUESTED: 'amber',
  ACCEPTED: 'blue',
  IN_TRANSIT: 'violet',
  DELIVERED: 'green',
  CANCELLED: 'red',
};

export const kycTone: Record<KycStatus, Tone> = {
  NOT_STARTED: 'gray',
  SUBMITTED: 'amber',
  VERIFIED: 'green',
  REJECTED: 'red',
};

export function KycBadge({ status, hasProof }: { status: KycStatus; hasProof?: boolean }) {
  // Details are saved but there is nothing to review: we are waiting for the user.
  if (status === 'SUBMITTED' && hasProof === false) return <Badge tone="gray" dot>No documents yet</Badge>;
  return (
    <Badge tone={kycTone[status]} dot>
      {kycStatusLabel[status]}
    </Badge>
  );
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export const bookingColumns: Column<Booking>[] = [
  {
    key: 'code',
    header: 'Booking',
    cell: (b) => (
      <div>
        <p className="whitespace-nowrap font-semibold">{b.code}</p>
        <p className="whitespace-nowrap text-xs text-muted">{formatDate(b.createdAt)}</p>
      </div>
    ),
  },
  {
    key: 'route',
    header: 'Route',
    cell: (b) => (
      <div className="flex items-center gap-2 whitespace-nowrap">
        <span className="font-medium">{b.pickup.city}</span>
        <span className="flex items-center gap-1 text-subtle" aria-hidden>
          <span className="size-1.5 rounded-full bg-success" />
          <span className="w-6 border-t border-dashed border-line-strong" />
          <span className="size-1.5 rounded-full bg-primary" />
        </span>
        <span className="font-medium">{b.drop.city}</span>
      </div>
    ),
  },
  {
    key: 'goods',
    header: 'Goods',
    hideBelow: 'xl',
    cell: (b) => (
      <div>
        <p>{b.goodsType}</p>
        <p className="text-xs text-muted">
          {b.weightTonnes} T · {truckTypeLabel[b.truckType]}
        </p>
      </div>
    ),
  },
  { key: 'supplier', header: 'Supplier', hideBelow: 'xl', cell: (b) => b.supplierName },
  {
    key: 'driver',
    header: 'Driver',
    hideBelow: 'md',
    cell: (b) => (b.driverName ? <span className="whitespace-nowrap">{b.driverName}</span> : <span className="text-subtle">Unassigned</span>),
  },
  { key: 'fare', header: 'Fare', className: 'text-right', cell: (b) => <span className="font-semibold tabular-nums">{formatINR(b.fare)}</span> },
  {
    key: 'status',
    header: 'Status',
    cell: (b) => (
      <Badge tone={bookingTone[b.status]} dot>
        {bookingStatusLabel[b.status]}
      </Badge>
    ),
  },
  {
    key: 'payment',
    header: 'Payment',
    hideBelow: 'lg',
    cell: (b) =>
      b.fareReceived ? (
        <Badge tone="green">{b.fareReceived === 'UPI' ? 'UPI to driver' : 'Cash to driver'}</Badge>
      ) : b.paymentStatus ? (
        <Badge tone={b.paymentStatus === 'CAPTURED' ? 'green' : 'gray'}>Online</Badge>
      ) : isFareDue(b) ? (
        <Badge tone="amber">Not confirmed</Badge>
      ) : (
        <span className="text-subtle">-</span>
      ),
  },
];
