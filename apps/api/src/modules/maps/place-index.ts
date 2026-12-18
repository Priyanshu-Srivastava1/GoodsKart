import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { haversineKm, INDIAN_CITIES, type PlaceResult, type PlaceSuggestion } from '@goodskart/shared-types';

/**
 * GoodsKart's own search over Indian towns, villages, areas and PIN codes, so address search does not depend on an
 * outside service when Google / Ola Maps are not set up. Data: GeoNames (CC BY 4.0), packed by
 * scripts/build-places.mjs into data/in-places.tsv.gz. It knows areas, not shops or house numbers, so every
 * result is marked approximate.
 */
export interface PlaceRow {
  name: string;
  pincode: string;
  district: string;
  state: string;
  lat: number;
  lng: number;
  /** The town itself, or for a village or area the district it is in. */
  city: string;
}

const MAX = 8;
const PREFIX = 'in:';

/** Lower case, accents and punctuation removed: "Jalpaiguri H.O" → "jalpaiguri h o". */
export const placeKey = (s: string) =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Smallest number of typing mistakes that turn `q` into the start of `name`, or `max` + 1 when there are more. */
export function prefixDistance(q: string, name: string, max: number): number {
  const b = name.slice(0, q.length + max);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= q.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (q[i - 1] === b[j - 1] ? 0 : 1));
      if (row[j]! < best) best = row[j]!;
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return Math.min(...prev, max + 1);
}

const TAB = 9;
const NL = 10;
/** Letters and digits as they are in placeKey; everything else separates words. The list is plain ASCII. */
const keyByte = (b: number) => (b >= 65 && b <= 90 ? b + 32 : (b >= 97 && b <= 122) || (b >= 48 && b <= 57) ? b : 32);
/** 1–36 for 0-9 and a-z, 0 for a space or the end. */
const letter = (b: number | undefined) => (b === undefined ? 0 : b >= 97 && b <= 122 ? b - 86 : b >= 48 && b <= 57 ? b - 47 : 0);
const BUCKETS = 37 * 37 * 37;

/**
 * Half a million places in about 60 MB (the free server has 512 MB in all): the list stays one block of text, the
 * numbers sit in typed arrays, and every word start is filed under its first three letters. No object per place.
 */
export class PlaceIndex {
  readonly size: number;
  private readonly text: Buffer;
  private readonly line: Uint32Array;
  private readonly lat: Float32Array;
  private readonly lng: Float32Array;
  private readonly pop: Uint32Array;
  /** 1 = a listed freight city or the town a district is named after: what people usually mean. */
  private readonly major: Uint8Array;
  private readonly pin: Uint32Array;
  /** All names as placeKey text, one per line; other spellings follow their place. */
  private readonly keys: Buffer;
  private readonly keyAt: Uint32Array;
  private readonly bucket = new Uint32Array(BUCKETS + 1);
  /** Per word start, in bucket order: its place, and where it begins in `keys`. */
  private readonly termRow: Uint32Array;
  private readonly termPos: Uint32Array;

  /** `tsv`: name, PIN, district, state, lat, lng, weight (population, or a little for a suburb), other spellings (comma separated, placeKey form). */
  constructor(tsv: Buffer) {
    const cities = new Set(INDIAN_CITIES.map((c) => placeKey(c.name)));
    let lines = tsv.length && tsv[tsv.length - 1] !== NL ? 1 : 0;
    for (let i = tsv.indexOf(NL); i >= 0; i = tsv.indexOf(NL, i + 1)) lines++;
    this.text = tsv;
    this.size = lines;
    this.line = new Uint32Array(lines + 1);
    this.lat = new Float32Array(lines);
    this.lng = new Float32Array(lines);
    this.pop = new Uint32Array(lines);
    this.major = new Uint8Array(lines);
    this.pin = new Uint32Array(lines);
    this.keyAt = new Uint32Array(lines + 1);
    const keys = Buffer.allocUnsafe(tsv.length + lines);
    let k = 0;
    const tabs = new Array<number>(8);
    for (let row = 0, at = 0; row < lines; row++) {
      let end = tsv.indexOf(NL, at);
      if (end < 0) end = tsv.length;
      let n = 0;
      for (let i = at; i < end; i++) if (tsv[i] === TAB && n < 7) tabs[n++] = i;
      while (n < 8) tabs[n++] = end;
      const num = (i: number) => Number(tsv.toString('latin1', tabs[i]! + 1, tabs[i + 1]!)) || 0;
      this.line[row] = at;
      this.pin[row] = num(0);
      this.lat[row] = num(3);
      this.lng[row] = num(4);
      this.pop[row] = num(5);
      this.keyAt[row] = k;
      for (let i = at; i < tabs[0]!; i++) {
        const b = keyByte(tsv[i]!);
        if (b !== 32 || (k > this.keyAt[row]! && keys[k - 1] !== 32)) keys[k++] = b;
      }
      if (k > this.keyAt[row]! && keys[k - 1] === 32) k--;
      const key = keys.toString('latin1', this.keyAt[row]!, k);
      this.major[row] = cities.has(key) || key === placeKey(tsv.toString('latin1', tabs[1]! + 1, tabs[2]!)) ? 1 : 0;
      keys[k++] = NL;
      for (let i = tabs[6]! + 1; i < end; i++) keys[k++] = tsv[i] === 44 ? NL : tsv[i]!;
      if (tabs[6]! + 1 < end) keys[k++] = NL;
      at = end + 1;
    }
    this.line[lines] = tsv.length + (tsv[tsv.length - 1] === NL ? 0 : 1);
    this.keyAt[lines] = k;
    this.keys = Buffer.from(keys.subarray(0, k));

    // File every word start under its first three letters: count, then place.
    const each = (visit: (row: number, pos: number, b: number) => void) => {
      for (let row = 0; row < lines; row++) {
        for (let i = this.keyAt[row]!; i < this.keyAt[row + 1]!; i++) {
          if (letter(this.keys[i]) && (i === this.keyAt[row] || !letter(this.keys[i - 1]))) visit(row, i, this.bucketOf(i));
        }
      }
    };
    let terms = 0;
    each((_r, _p, b) => {
      this.bucket[b + 1]!++;
      terms++;
    });
    for (let b = 0; b < BUCKETS; b++) this.bucket[b + 1]! += this.bucket[b]!;
    const next = this.bucket.slice();
    this.termRow = new Uint32Array(terms);
    this.termPos = new Uint32Array(terms);
    each((row, pos, b) => {
      const i = next[b]!++;
      this.termRow[i] = row;
      this.termPos[i] = pos;
    });
  }

  private bucketOf(pos: number) {
    const a = letter(this.keys[pos]);
    const b = a && letter(this.keys[pos + 1]);
    return (a * 37 + b) * 37 + (b && letter(this.keys[pos + 2]));
  }

  search(input: string, near?: { lat: number; lng: number }): PlaceSuggestion[] {
    const q = placeKey(input).replace(/[^a-z0-9 ]/g, '').trim();
    if (q.length < 2) return [];
    if (/^\d+$/.test(q)) return this.byPin(q);
    let hits = this.byName(q);
    if (hits.size < 3 && q.length >= 4) hits = new Map([...this.byTypo(q), ...hits]);
    // "noida sector 62", "jalpaiguri station": better the town than nothing.
    const words = q.split(' ').filter((w) => w.length >= 4).sort((a, b) => b.length - a.length);
    if (q.includes(' ')) for (const w of words) if (!hits.size) hits = this.byName(w, true);
    const scored: { row: number; s: number }[] = [];
    for (const [row, rank] of hits) {
      const far = near ? Math.min(haversineKm(near, { lat: this.lat[row]!, lng: this.lng[row]! }) / 150, 6) : 0;
      const length = Math.min(this.keys.indexOf(NL, this.keyAt[row]!) - this.keyAt[row]!, 40) / 20;
      scored.push({ row, s: rank * 10 - (this.major[row] ? 4 : 0) - Math.min(Math.log10(this.pop[row]! + 1) * 2, 14) + far + length });
    }
    scored.sort((a, b) => a.s - b.s || a.row - b.row);
    const seen = new Set<string>();
    const out: PlaceSuggestion[] = [];
    for (const { row } of scored) {
      const e = this.row(row);
      const k = placeKey(`${e.name}|${e.district}|${e.state}`);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(suggestion(e));
      if (out.length === MAX) break;
    }
    return out;
  }

  /** The closest known place, for a tap on the map. Null when nothing is within 30 km. */
  nearest(p: { lat: number; lng: number }): (PlaceRow & { km: number }) | null {
    let best = -1;
    let bestKm = 30;
    for (let i = 0; i < this.size; i++) {
      if (Math.abs(this.lat[i]! - p.lat) > 0.3 || Math.abs(this.lng[i]! - p.lng) > 0.35) continue;
      const km = haversineKm(p, { lat: this.lat[i]!, lng: this.lng[i]! });
      if (km < bestKm) [best, bestKm] = [i, km];
    }
    return best < 0 ? null : { ...this.row(best), km: bestKm };
  }

  private row(i: number): PlaceRow {
    const [name, pincode, district, state, lat, lng] = this.text.toString('latin1', this.line[i]!, this.line[i + 1]! - 1).split('\t');
    return { name: name!, pincode: pincode!, district: district!, state: state!, lat: Number(lat), lng: Number(lng), city: this.major[i] || this.pop[i]! >= 20_000 ? name! : district || name! };
  }

  /** Place → rank: 0 whole name, 1 start of the name, 2 start of a later word or of another spelling, 3 words spread over name, district and state. */
  private byName(q: string, townsOnly = q.length < 3): Map<number, number> {
    const words = q.split(' ');
    const whole = Buffer.from(q, 'latin1');
    const first = Buffer.from(words[0]!, 'latin1');
    const out = new Map<number, number>();
    const at = [0, 1, 2].map((i) => letter(first[i]));
    const from = (at[0]! * 37 + at[1]!) * 37 + at[2]!;
    // One or two letters typed: every bucket that starts with them.
    const to = first.length >= 3 ? from + 1 : first.length === 2 ? from + 37 : from + 37 * 37;
    const starts = (pos: number, what: Buffer) => {
      for (let i = 0; i < what.length; i++) if (this.keys[pos + i] !== what[i]) return false;
      return true;
    };
    for (let t = this.bucket[from]!; t < this.bucket[to]!; t++) {
      const row = this.termRow[t]!;
      const pos = this.termPos[t]!;
      if (townsOnly && !this.pop[row] && !this.major[row]) continue;
      let rank: number;
      if (starts(pos, whole)) {
        const nameStart = pos === this.keyAt[row];
        const ends = this.keys[pos + whole.length] === NL;
        rank = ends && (nameStart || this.keys[pos - 1] === NL) ? 0 : nameStart ? 1 : 2;
      } else if (words.length > 1 && starts(pos, first)) {
        const e = this.row(row);
        const all = ` ${placeKey(`${e.name} ${e.district} ${e.state}`)}`;
        if (!words.every((w) => all.includes(` ${w}`))) continue;
        rank = 3;
      } else continue;
      const had = out.get(row);
      if (had === undefined || rank < had) out.set(row, rank);
    }
    return out;
  }

  /**
   * "jalpaguri" → Jalpaiguri. Only known towns are compared, so a slip does not turn up far-away villages, and only
   * names with the same first letter: people rarely get that one wrong.
   */
  private byTypo(q: string): Map<number, number> {
    const max = q.length >= 9 ? 2 : 1;
    const out = new Map<number, number>();
    const l = letter(q.charCodeAt(0));
    for (let t = this.bucket[l * 37 * 37]!; t < this.bucket[(l + 1) * 37 * 37]!; t++) {
      const row = this.termRow[t]!;
      const pos = this.termPos[t]!;
      if (!(this.major[row] || this.pop[row]) || (pos !== this.keyAt[row] && this.keys[pos - 1] !== NL)) continue;
      const d = prefixDistance(q, this.keys.toString('latin1', pos, this.keys.indexOf(NL, pos)), max);
      if (d <= max && d + 2 < (out.get(row) ?? 99)) out.set(row, d + 2);
    }
    return out;
  }

  private byPin(q: string): PlaceSuggestion[] {
    if (q.length > 6 || q[0] === '0') return [];
    const size = 10 ** (6 - q.length);
    const from = Number(q) * size;
    const best = new Map<number, number>();
    const weight = (i: number) => this.pop[i]! + (this.major[i] ? 1e9 : 0);
    for (let i = 0; i < this.size; i++) {
      const pin = this.pin[i]!;
      if (pin < from || pin >= from + size) continue;
      const had = best.get(pin);
      if (had === undefined || weight(i) > weight(had)) best.set(pin, i);
    }
    return [...best.keys()].sort((a, b) => a - b).slice(0, MAX).map((pin) => {
      const e = this.row(best.get(pin)!);
      return { id: encodeId(e), main: e.pincode, secondary: [...new Set([e.name, e.district, e.state])].filter(Boolean).join(', '), source: 'places' };
    });
  }
}

const suggestion = (e: PlaceRow): PlaceSuggestion => ({
  id: encodeId(e),
  main: e.name,
  secondary: [[...new Set([e.district, e.state])].filter((x) => x && x !== e.name).join(', ') || e.state, e.pincode].filter(Boolean).join(' '),
  source: 'places',
});

const encodeId = (e: PlaceRow) => PREFIX + Buffer.from(JSON.stringify([e.name, e.pincode, e.district, e.state, e.lat, e.lng, e.city])).toString('base64url');

export function rowToPlace(e: PlaceRow): PlaceResult {
  const address = [...new Set([e.name, e.district, e.state])].filter(Boolean).join(', ');
  return {
    lat: e.lat,
    lng: e.lng,
    address: `${address} ${e.pincode}`.trim().slice(0, 160),
    city: e.city.slice(0, 60),
    state: e.state.slice(0, 60),
    pincode: /^\d{6}$/.test(e.pincode) ? e.pincode : null,
    source: 'places',
    approximate: true,
  };
}

/** "in:..." id → place, or null when it is not one of ours. The id carries the place, so no lookup is needed. */
export function decodeIndexId(id: string): PlaceResult | null {
  if (!id.startsWith(PREFIX) || id.length > 900) return null;
  try {
    const [name, pincode, district, state, lat, lng, city] = JSON.parse(Buffer.from(id.slice(PREFIX.length), 'base64url').toString('utf8')) as unknown[];
    if (![name, pincode, district, state, city].every((x) => typeof x === 'string') || !name || !state || !city) return null;
    if (typeof lat !== 'number' || typeof lng !== 'number' || !(lat > 6 && lat < 38 && lng > 67 && lng < 98)) return null;
    return rowToPlace({ name, pincode, district, state, lat, lng, city } as PlaceRow);
  } catch {
    return null;
  }
}

let loaded: PlaceIndex | null | undefined;
/** The packed list, read once. Null when the file is not there (the caller then uses the city list). */
export function placeIndex(): PlaceIndex | null {
  if (loaded !== undefined) return loaded;
  for (let dir = __dirname; ; dir = dirname(dir)) {
    const file = join(dir, 'data', 'in-places.tsv.gz');
    if (existsSync(file)) return (loaded = new PlaceIndex(gunzipSync(readFileSync(file))));
    if (dirname(dir) === dir) return (loaded = null);
  }
}
