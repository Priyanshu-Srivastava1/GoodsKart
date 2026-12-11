import { formatINR, loadStatusLabel, truckTypeLabel, type Load, type LoadStatus } from '@goodskart/shared-types';
import { formatDate } from './bookings';
import { Badge, type Column, type Tone } from './ui';

export const loadTone: Record<LoadStatus, Tone> = { OPEN: 'blue', BOOKED: 'green', CANCELLED: 'red', EXPIRED: 'gray' };

export const loadColumns: Column<Load>[] = [
  {
    key: 'code',
    header: 'Load',
    cell: (l) => (
      <div>
        <p className="whitespace-nowrap font-semibold">{l.code}</p>
        <p className="whitespace-nowrap text-xs text-muted">Posted {formatDate(l.createdAt)}</p>
      </div>
    ),
  },
  {
    key: 'route',
    header: 'Route',
    cell: (l) => (
      <div>
        <p className="whitespace-nowrap font-medium">
          {l.pickup.city} → {l.drop.city}
        </p>
        <p className="whitespace-nowrap text-xs text-muted">
          {l.distanceKm} km · pickup {formatDate(`${l.pickupDate}T00:00:00`)}
        </p>
      </div>
    ),
  },
  {
    key: 'goods',
    header: 'Goods',
    hideBelow: 'lg',
    cell: (l) => (
      <div>
        <p>{l.goodsCategory}</p>
        <p className="text-xs text-muted">
          {l.weightTonnes} T · {l.truckType ? truckTypeLabel[l.truckType] : `any ≥ ${l.minCapacityTonnes} T`}
        </p>
      </div>
    ),
  },
  { key: 'supplier', header: 'Supplier', hideBelow: 'xl', cell: (l) => <span className="whitespace-nowrap">{l.supplier.businessName}</span> },
  {
    key: 'offer',
    header: 'Offer',
    cell: (l) => (
      <div className="whitespace-nowrap">
        <p className="font-semibold tabular-nums">{formatINR(l.offer)}</p>
        <p className="text-xs text-muted">est. {formatINR(l.estimatedFreight, { compact: true })}</p>
      </div>
    ),
  },
  { key: 'quotes', header: 'Offers', hideBelow: 'lg', cell: (l) => <span className="tabular-nums">{l.quoteCount}</span> },
  {
    key: 'status',
    header: 'Status',
    cell: (l) => (
      <Badge tone={loadTone[l.status]} dot>
        {loadStatusLabel[l.status]}
      </Badge>
    ),
  },
];
