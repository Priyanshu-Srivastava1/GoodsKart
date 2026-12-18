// Packs GeoNames data (CC BY 4.0) into data/in-places.tsv.gz for the address search.
//   https://download.geonames.org/export/dump/IN.zip  places with positions and population
//   https://download.geonames.org/export/zip/IN.zip   PIN codes, and the names behind the state / district numbers
// Unzip both, then: node scripts/build-places.mjs <dump IN.txt> <zip IN.txt>
// Positions come only from the first file: many in the PIN code file are averages, tens of km off.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const [dumpFile, pinFile] = process.argv.slice(2);
const lines = (f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
const norm = (s) => (s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 111 * Math.cos((a.lat * Math.PI) / 180));

const title = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : s);
const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
const centre = (pts) => ({ lat: median(pts.map((p) => p.lat)), lng: median(pts.map((p) => p.lng)) });
const push = (map, key, v) => (map.has(key) ? map.get(key).push(v) : map.set(key, [v]));

const states = new Map();
const districts = new Map();
const offices = [];
for (const [, pin, name, state, s, district, d] of lines(pinFile)) {
  if (s) states.set(s, state);
  if (s && d) districts.set(`${s}.${d}`, title(district.replace(/\s*\(.*\)/, '').trim()));
  const office = norm(name.replace(/\(.*?\)/g, ' ').replace(/\b(h\.?\s?o|s\.?\s?o|b\.?\s?o|g\.?p\.?o)\.?\s*$/i, ''));
  if (office && /^\d{6}$/.test(pin)) offices.push({ pin, office, s, d });
}

// Places people live in (not abandoned or historical ones), plus sub-districts whose town has no entry of its own.
const kept = new Map();
const subDistricts = [];
for (const [, name, ascii, alt, lat, lng, cls, code, , , s, d, , , pop] of lines(dumpFile)) {
  const place = cls === 'P' && !/^PPL(H|Q|W|CH)$/.test(code);
  if ((!place && code !== 'ADM3') || !states.has(s)) continue;
  const row = { name: (ascii || name).normalize('NFKD').replace(/[^\x20-\x7e]/g, '').trim(), s, d, lat: +lat, lng: +lng, pop: +pop || 0, pin: '', alt: '' };
  const key = norm(row.name);
  if (!key) continue;
  if (!place) {
    subDistricts.push({ ...row, pop: 0 });
    continue;
  }
  // Other spellings people type (Bangalore / Bengaluru), Latin letters only, for towns of some size.
  if (row.pop >= 20000 || /^PPL[AC]/.test(code)) {
    const spellings = new Set(alt.split(',').filter((x) => /^[A-Za-z][A-Za-z .'-]{2,}$/.test(x)).map(norm));
    row.alt = [...spellings].filter((x) => x !== key && x.length >= 4 && x.split(' ').every((w) => w.length > 2)).slice(0, 12).join(',');
  }
  const same = (kept.get(`${key}|${s}`) ?? []).find((o) => km(o, row) < 3);
  if (!same) push(kept, `${key}|${s}`, row);
  else if (row.pop > same.pop) Object.assign(same, row);
}
for (const r of subDistricts) {
  const key = `${norm(r.name)}|${r.s}`;
  if (!(kept.get(key) ?? []).some((o) => km(o, r) < 30)) push(kept, key, r);
}

// A post office name often fits several villages. Offices that fit only one place show where each PIN code is; the
// others then get the same-named place close to that spot, or no PIN code at all.
const anchors = new Map();
const areaAnchors = new Map();
for (const o of offices) {
  o.places = kept.get(`${o.office}|${o.s}`) ?? [];
  const inDistrict = o.places.filter((r) => r.d === o.d);
  const sure = o.places.length === 1 ? o.places[0] : inDistrict.length === 1 ? inDistrict[0] : null;
  if (!sure) continue;
  push(anchors, o.pin, sure);
  push(areaAnchors, o.pin.slice(0, 3), sure);
}
const areas = new Map(
  [...areaAnchors].map(([k, v]) => {
    const c = centre(v);
    return [k, { ...c, reach: Math.max(12, 2 * median(v.map((r) => km(r, c)))) }];
  }),
);
const inArea = (r, pin) => {
  const a = areas.get(pin.slice(0, 3));
  return !!a && km(r, a) < a.reach;
};
const spots = new Map();
for (const [pin, v] of anchors) {
  const near = v.filter((r) => inArea(r, pin));
  if (near.length) spots.set(pin, centre(near));
}
for (const o of offices) {
  const spot = spots.get(o.pin);
  const fits = o.places.filter((r) => (spot ? km(r, spot) < 20 : inArea(r, o.pin)));
  if (!fits.length || (!spot && fits.length > 1)) continue;
  const best = spot ? fits.sort((a, b) => km(a, spot) - km(b, spot))[0] : fits[0];
  best.pin ||= o.pin;
}

const rows = [...kept.values()].flat();
// Suburbs rarely have a population of their own: lift them above far-away villages of the same name.
const metros = rows.filter((r) => r.pop >= 1e6);
for (const r of rows) if (!r.pop && metros.some((m) => km(m, r) < 25)) r.pop = 20;
const text = rows.map((r) => [r.name, r.pin, districts.get(`${r.s}.${r.d}`) ?? '', states.get(r.s), r.lat.toFixed(4), r.lng.toFixed(4), r.pop || '', r.alt].join('\t').replace(/[^\x09\x20-\x7e]/g, '')).sort().join('\n');
const out = gzipSync(text, { level: 9 });
writeFileSync(new URL('../data/in-places.tsv.gz', import.meta.url), out);
console.log(`${rows.length} places, ${new Set(rows.map((r) => r.pin)).size - 1} PIN codes, ${(out.length / 1e6).toFixed(2)} MB`);
