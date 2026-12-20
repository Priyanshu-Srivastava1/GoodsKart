/** Own place search (no Google / Ola key): ranking, typos, PIN codes, map taps. Small sample, no database. */
import { describe, it } from 'node:test';
import { answersQuery, haversineKm, mergeSuggestions } from '@goodskart/shared-types';
import { decodeIndexId, placeIndex, PlaceIndex } from '../src/modules/maps/place-index';
import { estimateRoute } from '../src/modules/maps/maps.service';
import { remainingLeg } from '../src/modules/tracking/tracking.service';
import { expect } from './helpers';

const index = new PlaceIndex(
  Buffer.from(
    [
      'Jalpai\t721628\tPurba Medinipur\tWest Bengal\t22.14\t87.92',
      'Jalpaiguri\t735101\tJalpaiguri\tWest Bengal\t26.5167\t88.7333',
      'Jalpaiguri\t735102\tJalpaiguri\tWest Bengal\t26.53\t88.72',
      'Siliguri\t734001\tDarjeeling\tWest Bengal\t26.71\t88.43\t515574',
      'New Jalpaiguri\t734007\tJalpaiguri\tWest Bengal\t26.68\t88.44',
      'Bengaluru\t560001\tBengaluru\tKarnataka\t12.9719\t77.5937\t8443675\tbangalore,bengalooru',
      'Rampur\t\tSaran\tBihar\t25.9\t84.8',
      'Rampur\t244901\tRampur\tUttar Pradesh\t28.81\t79.03\t325248',
      'Shivaji Nagar\t411005\tPune\tMaharashtra\t18.53\t73.84',
      'Shivaji Nagar\t560051\tBengaluru\tKarnataka\t12.98\t77.6',
    ].join('\n'),
  ),
);
const names = (q: string, near?: { lat: number; lng: number }) => index.search(q, near).map((s) => `${s.main}, ${s.secondary}`);

describe('own place search', () => {
  it('suggests the well-known town first while the name is still being typed', () => {
    expect(names('jalpa')[0]).toBe('Jalpaiguri, West Bengal 735101');
    expect(names('jalpa')).toHaveLength(3);
  });
  it('matches later words, and the district or state typed after the name', () => {
    expect(names('new jalp')).toEqual(['New Jalpaiguri, Jalpaiguri, West Bengal 734007']);
    expect(names('shivaji nagar, pune')).toEqual(['Shivaji Nagar, Pune, Maharashtra 411005']);
  });
  it('puts the nearer of two same-named places first', () => {
    expect(names('shivaji', { lat: 12.97, lng: 77.59 })[0]).toMatch(/Bengaluru/);
    expect(names('shivaji', { lat: 18.52, lng: 73.85 })[0]).toMatch(/Pune/);
  });
  it('forgives small spelling mistakes but does not invent places', () => {
    expect(names('jalpaguri')[0]).toMatch(/Jalpaiguri/);
    expect(names('siligudi')[0]).toMatch(/Siliguri/);
    expect(names('zzzzzz')).toEqual([]);
  });
  it('knows other spellings, and puts the big town above a village of the same name', () => {
    expect(names('bangal')[0]).toMatch(/^Bengaluru, Karnataka/);
    expect(names('rampur')[0]).toMatch(/Uttar Pradesh/);
    expect(names('rampur')).toHaveLength(2);
  });
  it('finds PIN codes and gives back the chosen place', () => {
    const s = index.search('735101');
    expect(s[0]).toMatchObject({ main: '735101', secondary: 'Jalpaiguri, West Bengal', source: 'places' });
    expect(decodeIndexId(s[0]!.id)).toEqual({ lat: 26.5167, lng: 88.7333, address: 'Jalpaiguri, West Bengal 735101', city: 'Jalpaiguri', state: 'West Bengal', pincode: '735101', source: 'places', approximate: true });
    expect(decodeIndexId('in:nonsense')).toBe(null);
    // A town is its own city; an area belongs to its district.
    expect(decodeIndexId(index.search('siliguri')[0]!.id)!.city).toBe('Siliguri');
    expect(decodeIndexId(index.search('new jalp')[0]!.id)!.city).toBe('Jalpaiguri');
  });
  it('names the nearest place for a tap on the map, and nothing far out at sea', () => {
    expect(index.nearest({ lat: 26.7, lng: 88.42 })?.name).toBe('Siliguri');
    expect(index.nearest({ lat: 10, lng: 70 })).toBe(null);
  });
});

describe('the real list (data/in-places.tsv.gz)', () => {
  it('puts well-known places first and in the right spot, quickly', () => {
    const real = placeIndex()!;
    expect(real.size).toBeGreaterThan(500_000);
    const known: [string, number, number][] = [
      ['jalpa', 26.52, 88.72],
      ['siliguri', 26.71, 88.43],
      ['koramangala', 12.935, 77.624],
      ['560034', 12.935, 77.624],
      ['andheri', 19.12, 72.85],
      ['hinjewadi', 18.591, 73.739],
      ['rajarhat', 22.6, 88.47],
      ['bangalore', 12.97, 77.59],
      ['jalpaiguri railway station', 26.52, 88.72],
    ];
    const t = Date.now();
    for (const [q, lat, lng] of known) {
      const place = decodeIndexId(real.search(q)[0]!.id)!;
      const km = haversineKm(place, { lat, lng });
      if (km > 6) throw new Error(`${q}: ${place.address} is ${Math.round(km)} km off`);
    }
    if (Date.now() - t > 2000) throw new Error('search is too slow');
  });
});

describe('own list + OpenStreetMap together', () => {
  const own = [
    { id: 'in:1', main: 'Muzaffarpur', secondary: 'Bihar', source: 'places' as const },
    { id: 'in:2', main: 'Muzaffarpur', secondary: 'Agra, Uttar Pradesh', source: 'places' as const },
  ];
  const osm = [
    { id: 'osm:1', main: 'Bairiya', secondary: 'Muzaffarpur, Bihar 842003', source: 'osm' as const },
    { id: 'osm:2', main: 'Muzaffarpur', secondary: 'Bihar', source: 'osm' as const },
  ];
  it('an area typed with its city: the area comes first, not the city', () => {
    expect(answersQuery('bairiya,muzaffarpur', own)).toBe(false);
    const m = mergeSuggestions('bairiya,muzaffarpur', [own, osm]);
    expect(m[0]!.main).toBe('Bairiya');
    expect(m.filter((s) => s.main === 'Muzaffarpur' && s.secondary === 'Bihar')).toHaveLength(1);
  });
  it('a slightly different spelling still counts as the place typed', () => {
    expect(mergeSuggestions('bairia muzaffarpur', [own, osm])[0]!.main).toBe('Bairiya');
  });
  it('a town typed alone keeps our own list first', () => {
    expect(answersQuery('muzaffarpur', own)).toBe(true);
    expect(mergeSuggestions('muzaffarpur', [own, osm])[0]!.id).toBe('in:1');
  });
});

describe('live ETA without a road line', () => {
  const pickup = { lat: 26.1105, lng: 85.3655 };
  const start = { lat: 26.155, lng: 85.405 };
  it('counts down the last kilometres (no 5 km minimum for a moving truck)', () => {
    expect(1).toBeGreaterThan(estimateRoute({ lat: 26.115, lng: 85.37 }, pickup, true).distanceKm);
    expect(estimateRoute({ lat: 26.115, lng: 85.37 }, pickup).distanceKm).toBe(5);
  });
  it('scales the last asked leg to where the truck is now, so the ETA does not stand still', () => {
    const leg = estimateRoute(start, pickup, true);
    const half = { lat: (start.lat + pickup.lat) / 2, lng: (start.lng + pickup.lng) / 2 };
    const now = remainingLeg(leg, half, { from: start, to: pickup });
    expect(leg.distanceKm * 0.6).toBeGreaterThan(now.distanceKm);
    expect(leg.durationMinutes).toBeGreaterThan(now.durationMinutes);
  });
});
