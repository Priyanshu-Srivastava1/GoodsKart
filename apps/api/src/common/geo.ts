import { BadRequestException } from '@nestjs/common';
import { findCity } from '@goodskart/shared-types';
import type { PrismaService } from '../prisma/prisma.service';

export interface LatLng {
  lat: number;
  lng: number;
}

/** Coordinates for a place: explicit lat/lng win, else the city centre from the built-in city list. */
export function locate(city: string, state: string, lat?: number, lng?: number): LatLng {
  if (lat !== undefined && lng !== undefined) return { lat, lng };
  const c = findCity(city, state) ?? findCity(city);
  if (!c) throw new BadRequestException({ message: `We can't place "${city}" on the map yet. Pick a nearby city from the list.`, code: 'UNKNOWN_CITY' });
  return { lat: c.lat, lng: c.lng };
}

export async function setDriverLocation(prisma: PrismaService, driverId: string, p: LatLng) {
  await prisma.$executeRaw`
    UPDATE "DriverProfile" SET "lastLocation" = ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326)::geography, "lastSeenAt" = now()
    WHERE id = ${driverId}::uuid`;
}

/** Driver's last known position, or null. */
export async function driverLocation(prisma: PrismaService, driverId: string): Promise<LatLng | null> {
  const rows = await prisma.$queryRaw<{ lat: number | null; lng: number | null }[]>`
    SELECT ST_Y("lastLocation"::geometry) AS lat, ST_X("lastLocation"::geometry) AS lng FROM "DriverProfile" WHERE id = ${driverId}::uuid`;
  const r = rows[0];
  return r && r.lat != null && r.lng != null ? { lat: r.lat, lng: r.lng } : null;
}

/** Today in India as a Date at UTC midnight (matches @db.Date columns). */
export function todayDate(): Date {
  const iso = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  return new Date(`${iso}T00:00:00Z`);
}
export const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
