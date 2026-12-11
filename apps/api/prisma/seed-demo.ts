/**
 * DEV-ONLY SAMPLE DATA for reviewing populated screens. Never run against staging or production.
 * Creates sample suppliers, drivers (with vehicles, locations and routes), bookings and open marketplace loads
 * with a few driver offers. Every person and business is tagged "(sample)"; sample load codes start GK-LS.
 * Sample people still sign in through the real OTP flow (phones 80000 0000x / 90000 0000x).
 *
 *   npm run db:seed:demo -w @goodskart/api
 */
import { existsSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { estimateFreight, findCity, roadDistanceKm } from '@goodskart/shared-types';
import { PrismaClient, type TruckType, type BookingStatus } from '../src/generated/prisma/client';

if (existsSync('.env')) process.loadEnvFile('.env');
if (process.env.NODE_ENV === 'production') throw new Error('Refusing to load sample data with NODE_ENV=production');

const cities = [
  { city: 'Mumbai', state: 'Maharashtra', lat: 19.076, lng: 72.8777 },
  { city: 'Pune', state: 'Maharashtra', lat: 18.5204, lng: 73.8567 },
  { city: 'Delhi', state: 'Delhi', lat: 28.6139, lng: 77.209 },
  { city: 'Jaipur', state: 'Rajasthan', lat: 26.9124, lng: 75.7873 },
  { city: 'Ahmedabad', state: 'Gujarat', lat: 23.0225, lng: 72.5714 },
  { city: 'Bengaluru', state: 'Karnataka', lat: 12.9716, lng: 77.5946 },
  { city: 'Chennai', state: 'Tamil Nadu', lat: 13.0827, lng: 80.2707 },
  { city: 'Hyderabad', state: 'Telangana', lat: 17.385, lng: 78.4867 },
];
const drivers = ['Ramesh Yadav', 'Suresh Patil', 'Gurpreet Singh', 'Anil Kumar', 'Mohammed Irfan', 'Vijay Reddy'];
const suppliers = ['Shree Ganesh Traders', 'Balaji Agro Exports', 'Navkar Textiles', 'Kaveri Cements'];
const plates = ['MH12AB4521', 'MH04CD7781', 'PB10EF2290', 'HR55GH1003', 'KA01JK3345', 'TS09LM6672'];
const trucks: TruckType[] = ['LCV_14FT', 'TRUCK_19FT', 'TRUCK_32FT', 'PICKUP_8FT', 'TRAILER', 'CONTAINER'];
const statuses: BookingStatus[] = ['REQUESTED', 'ACCEPTED', 'IN_TRANSIT', 'DELIVERED', 'DELIVERED', 'CANCELLED'];
const goods = ['FMCG cartons', 'Steel coils', 'Cement bags', 'Textile rolls', 'Onions', 'Electronics'];

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    if (await prisma.booking.count({ where: { code: { startsWith: 'GK-S' } } })) {
      console.log('Sample people and bookings already loaded.');
    } else {
      await people(prisma);
    }
    if (await prisma.load.count({ where: { code: { startsWith: 'GK-LS' } } })) {
      console.log('Sample marketplace loads already loaded.');
    } else {
      await marketplace(prisma);
    }
  } finally {
    await prisma.$disconnect();
  }
}

async function people(prisma: PrismaClient) {
  {
    const driverIds: string[] = [];
    for (const [i, name] of drivers.entries()) {
      const c = cities[i % cities.length]!;
      const u = await prisma.user.create({
        data: {
          phone: `90000000${String(i).padStart(2, '0')}`,
          phoneVerified: true,
          name: `${name} (sample)`,
          roles: { create: { role: 'DRIVER' } },
          driver: {
            create: {
              licenseNumber: `MH122011${String(1000000 + i).slice(-7)}`,
              baseCity: c.city,
              baseState: c.state,
              kycStatus: i === 3 ? 'SUBMITTED' : 'VERIFIED',
              isOnline: i % 3 !== 2 && i !== 3,
              rating: i === 3 ? null : 4.2 + (i % 4) * 0.2,
              completedTrips: 12 + i * 17,
              vehicles: { create: { registrationNumber: plates[i]!, truckType: trucks[i]!, capacityTonnes: [7, 9, 21, 1.5, 28, 25][i]!, isPrimary: true, status: i === 3 ? 'PENDING' : 'APPROVED' } },
            },
          },
        },
        include: { driver: true },
      });
      driverIds.push(u.driver!.id);
    }
    const supplierIds: string[] = [];
    for (const [i, businessName] of suppliers.entries()) {
      const c = cities[(i + 3) % cities.length]!;
      const u = await prisma.user.create({
        data: {
          phone: `80000000${String(i).padStart(2, '0')}`,
          phoneVerified: true,
          name: 'Sample Contact',
          roles: { create: { role: 'SUPPLIER' } },
          addresses: { create: { label: 'Warehouse', line1: 'Sample warehouse, Plot 12', city: c.city, state: c.state, pincode: '400001', isDefault: true } },
          supplier: { create: { businessName: `${businessName} (sample)`, goodsCategory: 'FMCG', kycStatus: i === 3 ? 'SUBMITTED' : 'VERIFIED' } },
        },
        include: { supplier: true },
      });
      supplierIds.push(u.supplier!.id);
    }
    for (let i = 0; i < 18; i++) {
      const from = cities[i % cities.length]!;
      const to = cities[(i + 3) % cities.length]!;
      const status = statuses[i % statuses.length]!;
      const distanceKm = 180 + ((i * 137) % 1300);
      await prisma.booking.create({
        data: {
          code: `GK-S${10400 + i}`,
          supplierId: supplierIds[i % supplierIds.length]!,
          driverId: status === 'REQUESTED' ? null : driverIds[i % driverIds.length]!,
          pickupAddress: 'Sample warehouse', pickupCity: from.city, pickupState: from.state, pickupLat: from.lat, pickupLng: from.lng,
          dropAddress: 'Sample depot', dropCity: to.city, dropState: to.state, dropLat: to.lat, dropLng: to.lng,
          goodsType: goods[i % goods.length]!, weightTonnes: 2 + (i % 9) * 2, truckType: trucks[i % trucks.length]!,
          distanceKm, farePaise: BigInt(Math.round(distanceKm * (38 + (i % 5) * 6)) * 100), status,
          pickupAt: new Date(Date.now() + ((i % 6) - 2) * 86_400_000),
          createdAt: new Date(Date.now() - (i % 10) * 86_400_000),
        },
      });
    }
    console.log(`Loaded ${drivers.length} sample drivers, ${suppliers.length} sample suppliers, 18 sample bookings.`);
  }
}

const sampleLoads = [
  { from: 'Pune', to: 'Mumbai', goods: 'FMCG', desc: '600 cartons of biscuits', t: 6, type: 'TRUCK_19FT' as TruckType | null },
  { from: 'Mumbai', to: 'Ahmedabad', goods: 'Textiles', desc: 'Fabric rolls', t: 8, type: null },
  { from: 'Delhi', to: 'Jaipur', goods: 'Construction', desc: 'Cement bags', t: 18, type: 'TRUCK_32FT' as TruckType | null },
  { from: 'Jaipur', to: 'Delhi', goods: 'Agriculture', desc: 'Onions in jute bags', t: 9, type: null },
  { from: 'Ahmedabad', to: 'Pune', goods: 'Industrial', desc: 'Machine parts on pallets', t: 12, type: 'TRUCK_32FT' as TruckType | null },
  { from: 'Bengaluru', to: 'Chennai', goods: 'Electronics', desc: 'Boxed televisions', t: 4, type: 'LCV_14FT' as TruckType | null },
  { from: 'Hyderabad', to: 'Bengaluru', goods: 'FMCG', desc: 'Packaged drinking water', t: 14, type: null },
  { from: 'Chennai', to: 'Hyderabad', goods: 'Furniture', desc: 'Office chairs and desks', t: 3, type: 'LCV_14FT' as TruckType | null },
];

async function marketplace(prisma: PrismaClient) {
  const sDrivers = await prisma.driverProfile.findMany({ where: { user: { phone: { startsWith: '90000000' } } }, include: { user: true, vehicles: true }, orderBy: { user: { phone: 'asc' } } });
  const sSuppliers = await prisma.supplierProfile.findMany({ where: { user: { phone: { startsWith: '80000000' } } }, orderBy: { user: { phone: 'asc' } } });
  if (!sDrivers.length || !sSuppliers.length) throw new Error('Sample people missing');

  // Where each sample driver is now, and the routes they like to run.
  for (const [i, d] of sDrivers.entries()) {
    const c = findCity(d.baseCity, d.baseState) ?? findCity(cities[i % cities.length]!.city)!;
    await prisma.driverProfile.update({ where: { id: d.id }, data: { currentCity: c.name, currentState: c.state } });
    await prisma.$executeRaw`UPDATE "DriverProfile" SET "lastLocation" = ST_SetSRID(ST_MakePoint(${c.lng}, ${c.lat}), 4326)::geography, "lastSeenAt" = now() WHERE id = ${d.id}::uuid`;
    const to = cities[(i + 3) % cities.length]!;
    if (to.city !== c.name) await prisma.preferredRoute.create({ data: { driverId: d.id, fromCity: c.name, fromState: c.state, toCity: to.city, toState: to.state } });
  }

  const today = new Date(new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10) + 'T00:00:00Z');
  for (const [i, s] of sampleLoads.entries()) {
    const a = findCity(s.from)!;
    const b = findCity(s.to)!;
    const km = roadDistanceKm(a, b);
    const est = estimateFreight(s.type ?? (s.t <= 9 ? 'TRUCK_19FT' : 'TRUCK_32FT'), km);
    const load = await prisma.load.create({
      data: {
        code: `GK-LS${10100 + i}`,
        supplierId: sSuppliers[i % sSuppliers.length]!.id,
        pickupAddress: 'Sample warehouse, Plot 12', pickupCity: a.name, pickupState: a.state, pickupLat: a.lat, pickupLng: a.lng,
        dropAddress: 'Sample depot, Gate 2', dropCity: b.name, dropState: b.state, dropLat: b.lat, dropLng: b.lng,
        pickupDate: new Date(today.getTime() + (1 + (i % 5)) * 86_400_000),
        goodsCategory: s.goods, goodsDescription: `${s.desc} (sample)`, weightTonnes: s.t,
        truckType: s.type, minCapacityTonnes: s.t,
        loadingInstructions: i % 2 ? 'Forklift available at dock' : null,
        distanceKm: km, offerPaise: BigInt(Math.round((est * (0.9 + (i % 3) * 0.1)) / 10_000) * 10_000),
        dedupeKey: `sample-${i}`,
      },
    });
    // A couple of offers from verified sample drivers whose truck fits.
    const fit = sDrivers.filter((d) => d.kycStatus === 'VERIFIED' && d.vehicles.some((v) => v.status === 'APPROVED' && Number(v.capacityTonnes) >= s.t && (!s.type || v.truckType === s.type)));
    for (const [j, d] of fit.slice(0, i % 3).entries()) {
      const v = d.vehicles.find((x) => x.status === 'APPROVED' && Number(x.capacityTonnes) >= s.t && (!s.type || x.truckType === s.type))!;
      const amount = j === 0 ? load.offerPaise : load.offerPaise + 150_000n;
      await prisma.loadQuote.create({ data: { loadId: load.id, driverId: d.id, vehicleId: v.id, amountPaise: amount, kind: amount === load.offerPaise ? 'ACCEPT_OFFER' : 'COUNTER', message: j === 0 ? null : 'Includes tolls (sample)' } });
    }
  }
  console.log(`Loaded ${sampleLoads.length} sample open loads with offers, sample driver locations and routes.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
