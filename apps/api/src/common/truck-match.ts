import { EQUIVALENT_TRUCK_TYPES } from '@goodskart/shared-types';
import { Prisma } from '../generated/prisma/client';

/** SQL twin of truckTypeMatches(): load `l` accepts vehicle `v`. Built from the same pairs, so both stay in sync. */
export const TRUCK_TYPE_FITS = Prisma.raw(
  `(l."truckType" IS NULL OR l."truckType" = v."truckType" OR (l."truckType"::text, v."truckType"::text) IN (${EQUIVALENT_TRUCK_TYPES.map(([a, b]) => `('${a}','${b}')`).join(', ')}))`,
);
