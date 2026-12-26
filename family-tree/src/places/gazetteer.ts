import { fold } from '../model/names';
import { REGIONS, STATES, STATE_NAME } from './regions';

/** One suggestion for a place name. */
export interface PlaceHit {
  /** Full modern name: "Howells, Colfax County, Nebraska". */
  label: string;
  lat: number;
  lon: number;
  via: 'index' | 'region';
  /** Other places fit just as well, and this one is only the largest. */
  guess?: boolean;
}

export interface PlaceFiles {
  us: string;
  europe: string;
  world: string;
  countries: string;
}

const key = (s: string): string =>
  fold(s).replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/^st /, 'saint ').replace(/^ste /, 'sainte ').trim();

interface Context {
  /** Allowed country codes, most likely first. */
  countries: string[];
  admin?: string;
  at?: [number, number];
  km?: number;
  label: string;
}

/** A district as records write it: "Kreis Stolp", "okres Písek", "Seljord sogn". */
const district = (s: string): string =>
  key(s).replace(/^(okres|kreis|landkreis|bezirk|bez|powiat|pow|gmina|obec|gemeinde|district|co|county|concelho|freguesia|amt) (?:of )?/, '')
    .replace(/ (parish|sogn|socken|sokn|kommune|kommun|fylke|amt|herred|lan|laani|pitaja|district|distrikt|kreis|county|co)$/, '');

/**
 * An offline index of about 190,000 places. It exists so that the places in your family's history
 * never have to be sent to a mapping service.
 */
export class Gazetteer {
  private name: string[] = [];
  private region: number[] = [];
  private lat: number[] = [];
  private lon: number[] = [];
  private pop: number[] = [];
  private regions: { country: string; admin: string; label: string; key: string }[] = [];
  /** Folded names in order, main and alternate, for finding by prefix. */
  private keys: string[] = [];
  private keyRow: Int32Array = new Int32Array(0);
  private counties: { key: string; name: string; state: string; lat: number; lon: number }[] = [];
  private contexts = new Map<string, Context>();
  private adminByName = new Map<string, Set<string>>();

  constructor(files: PlaceFiles) {
    const pairs: [string, number][] = [];
    const add = (name: string, region: number, lat: number, lon: number, pop: number, alts?: string) => {
      const row = this.name.length;
      this.name.push(name);
      this.region.push(region);
      this.lat.push(lat);
      this.lon.push(lon);
      this.pop.push(pop);
      const main = key(name);
      pairs.push([main, row]);
      if (alts) for (const a of alts.split('|')) {
        const k = key(a);
        if (k && k !== main) pairs.push([k, row]);
      }
    };

    const [towns, counties] = files.us.split('\n\n');
    const usRegions = new Map<string, number>();
    for (const line of towns.split('\n')) {
      const [name, state, county, lat, lon, pop] = line.split('\t');
      if (!state) continue;
      const code = `${state}|${county}`;
      let region = usRegions.get(code);
      if (region === undefined) {
        const label = `${county ? `${countyLabel(county, state)}, ` : ''}${STATE_NAME.get(state) ?? state}`;
        region = this.regions.push({ country: 'US', admin: state, label, key: key(label) }) - 1;
        usRegions.set(code, region);
      }
      add(name, region, +lat, +lon, +(pop || 0));
    }
    for (const line of counties.split('\n')) {
      const [name, state, lat, lon] = line.split('\t');
      if (state) this.counties.push({ key: key(name), name, state, lat: +lat, lon: +lon });
    }

    const countryName = new Map<string, string>();
    for (const line of files.countries.split('\n')) {
      const [iso, name, lat, lon] = line.split('\t');
      if (!name) continue;
      countryName.set(iso, name);
      this.contexts.set(key(name), { countries: [iso], at: [+lat, +lon], label: name });
    }
    for (const text of [files.europe, files.world]) {
      let region = -1;
      for (const line of text.split('\n')) {
        if (line[0] === '#') {
          const [country, admin = ''] = line.slice(1).split('\t');
          const place = countryName.get(country) ?? country;
          const label = admin && key(admin) !== key(place) ? `${admin}, ${place}` : place;
          region = this.regions.push({ country, admin: key(admin), label, key: key(label) }) - 1;
          if (admin) (this.adminByName.get(key(admin)) ?? this.adminByName.set(key(admin), new Set()).get(key(admin))!).add(country);
          continue;
        }
        const [name, lat, lon, pop, alts] = line.split('\t');
        if (lat) add(name, region, +lat, +lon, +(pop || 0), alts);
      }
    }
    for (const reg of REGIONS) {
      const names = reg.names.split('|');
      for (const n of names) this.contexts.set(key(n), { countries: reg.in, ...(reg.at && { at: reg.at }), ...(reg.km && { km: reg.km }), ...(reg.admin && { admin: key(reg.admin) }), label: names[0] });
    }

    pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    this.keys = pairs.map((p) => p[0]);
    this.keyRow = Int32Array.from(pairs, (p) => p[1]);
  }

  private label(row: number): string {
    const name = this.name[row];
    const region = this.regions[this.region[row]].label;
    // "Prague, Prague, Czechia" says nothing more than "Prague, Czechia".
    return region.startsWith(`${name}, `) ? region : `${name}, ${region}`;
  }

  /** First position in the sorted keys that is not before `k`. */
  private lower(k: string): number {
    let lo = 0, hi = this.keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.keys[mid] < k) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  private exact(k: string): number[] {
    const rows = new Set<number>();
    for (let i = this.lower(k); i < this.keys.length && this.keys[i] === k; i++) rows.add(this.keyRow[i]);
    return [...rows];
  }

  private stateOf(part: string): string | undefined {
    const bare = part.trim().replace(/\.$/, '').replace(/ territory$/i, '');
    const k = key(bare);
    return STATES.find((s) => s.code === bare.toUpperCase() || key(s.name) === k || s.aliases.some((a) => key(a) === k))?.code;
  }

  /** Suggestions while someone types: "clark, neb" finds Clarkson, Colfax County, Nebraska. */
  search(query: string, limit = 8): PlaceHit[] {
    const [head, ...rest] = query.split(',').map((s) => s.trim());
    const k = key(head ?? '');
    if (k.length < 2) return [];
    const wanted = rest.map(key).filter(Boolean);
    const state = rest.map((r) => this.stateOf(r)).find(Boolean);
    const context = wanted.map((w) => this.contexts.get(w)).filter((c): c is Context => !!c);
    const found = new Map<number, number>();
    for (let i = this.lower(k), seen = 0; i < this.keys.length && this.keys[i].startsWith(k) && seen < 6000; i++, seen++) {
      const row = this.keyRow[i];
      const region = this.regions[this.region[row]];
      if (state && !(region.country === 'US' && region.admin === state)) {
        if (!wanted.some((w) => region.key.includes(w))) continue;
      } else if (!state && context.length) {
        if (!context.some((c) => c.countries.includes(region.country))) continue;
      } else if (wanted.length && !state && !wanted.every((w) => ` ${region.key}`.includes(` ${w}`))) continue;
      const isExact = this.keys[i] === k;
      const isMain = key(this.name[row]) === this.keys[i];
      const score = (isExact ? 50 : 0) + (isMain ? 4 : 0) + Math.log2(1 + this.pop[row]) * 4 + (region.country === 'US' ? 5 : 0) - (this.keys[i].length - k.length) * 0.6;
      if (score > (found.get(row) ?? -Infinity)) found.set(row, score);
    }
    const hits: PlaceHit[] = [...found].sort((a, b) => b[1] - a[1]).slice(0, limit)
      .map(([row]) => ({ label: this.label(row), lat: this.lat[row], lon: this.lon[row], via: 'index' as const }));
    const county = this.findCounty(head, state);
    if (county) hits.splice(Math.min(1, hits.length), 0, county);
    return dedupe(hits).slice(0, limit);
  }

  private findCounty(part: string, state: string | undefined): PlaceHit | undefined {
    if (!state) return undefined;
    const k = key(part).replace(/ (county|co|parish)$/, '');
    const c = this.counties.find((x) => x.state === state && x.key === k);
    return c && { label: `${countyLabel(c.name, c.state)}, ${STATE_NAME.get(c.state)}`, lat: c.lat, lon: c.lon, via: 'region' };
  }

  /**
   * Finds where a place name from a record is today. Reads from the most exact part outward, so
   * "St. John Cemetery, Howells, Colfax, Nebraska, USA" lands on Howells.
   */
  locate(text: string): PlaceHit | undefined {
    const parts = text.split(/[,;]|\s+[–-]\s+/).map((s) => s.replace(/[()?[\]]/g, ' ').trim()).filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      const rest = parts.slice(i + 1);
      const hit = this.place(parts[i], rest);
      if (hit) return hit;
    }
    // No town was recognized, so fall back to the most exact region named.
    for (let i = 0; i < parts.length; i++) {
      const state = this.stateOf(parts[i]);
      // On its own, "Me" or "In" is a word, not Maine or Indiana.
      const spelledOut = state && key(parts[i]).replace(/ territory$/, '') === key(STATE_NAME.get(state)!);
      if (state && (parts.length > 1 || spelledOut)) return this.stateHit(state);
      const c = this.contexts.get(key(parts[i]));
      if (c?.at) return { label: c.label, lat: c.at[0], lon: c.at[1], via: 'region' };
    }
    return undefined;
  }

  private stateHit(state: string): PlaceHit {
    const list = this.counties.filter((c) => c.state === state);
    const mean = (f: (c: { lat: number; lon: number }) => number) => list.reduce((s, c) => s + f(c), 0) / list.length;
    return { label: STATE_NAME.get(state)!, lat: +mean((c) => c.lat).toFixed(2), lon: +mean((c) => c.lon).toFixed(2), via: 'region' };
  }

  private place(part: string, rest: string[]): PlaceHit | undefined {
    const k = key(part).replace(/^(near|bei|city of|town of|village of|of) /, '');
    if (!k) return undefined;
    const state = rest.map((r) => this.stateOf(r)).find(Boolean);
    const saysCounty = / (county|co|parish)$/.test(k);
    if (saysCounty) return this.findCounty(part, state);
    // A country or region on its own isn't a town, even if a hamlet somewhere shares the name.
    if (!rest.length && (this.contexts.has(k) || this.stateOf(part))) return undefined;
    // "Ohio, USA" is the state, not the village of Ohio in Illinois.
    if (this.stateOf(part) && rest.every((r) => this.contexts.get(key(r))?.countries.every((c) => c === 'US'))) return undefined;
    // "Colfax, Nebraska": a county, unless a town of that name exists there.
    const contexts = rest.map((r) => this.contexts.get(key(r))).filter((c): c is Context => !!c);
    if (this.contexts.has(k) && contexts.length && !state && !rest.some((r) => key(r) === k)) return undefined;

    const bare = k.replace(/ (township|twp|precinct|village|city|town)$/, '');
    let rows = this.exact(k);
    if (!rows.length && bare !== k) rows = this.exact(bare);
    const restKeys = rest.map(key);
    // Parts that aren't a state or country are usually the district, named after its main town.
    const hints = rest.filter((r) => !this.stateOf(r) && !this.contexts.has(key(r))).map((r) => ({ key: district(r), rows: this.exact(district(r)) }));
    const scored = rows.map((row) => {
      const region = this.regions[this.region[row]];
      const [lat, lon] = [this.lat[row], this.lon[row]];
      let score = Math.log2(1 + this.pop[row]) + (key(this.name[row]) === k ? 1.5 : 0);
      let fits = !rest.length;
      if (state) {
        if (region.country !== 'US' || region.admin !== state) return undefined;
        fits = true;
        const county = region.key.replace(/ (county|parish|borough|census area).*$/, '');
        if (restKeys.some((r) => r.replace(/ (county|co|parish)$/, '') === county)) score += 40;
      } else {
        for (const c of contexts) {
          const at = c.countries.indexOf(region.country);
          if (at < 0 || (c.km && c.at && distance(lat, lon, ...c.at) > c.km)) return undefined;
          fits = true;
          score += 10 - at * 2;
        }
        if (contexts.some((c) => c.admin === region.admin) || restKeys.some((r) => r.length > 2 && (region.admin === r || region.key.startsWith(`${r} `)))) {
          score += 25;
          fits = true;
        }
      }
      let loose = 0;
      for (const h of hints) {
        if (h.key.length > 2 && (region.admin === h.key || region.key.startsWith(h.key))) continue;
        const km = Math.min(...h.rows.filter((x) => x !== row && this.regions[this.region[x]].country === region.country).map((x) => distance(lat, lon, this.lat[x], this.lon[x])));
        if (km < 60) score += 16 * (1 - km / 60);
        else loose++;
      }
      return { row, score, fits, loose };
    }).filter((x): x is { row: number; score: number; fits: boolean; loose: number } => !!x?.fits);
    scored.sort((a, b) => b.score - a.score);
    const best = scored[0];
    if (best) {
      const rivals = scored.filter((s) => s !== best && best.score - s.score < 6 && distance(this.lat[s.row], this.lon[s.row], this.lat[best.row], this.lon[best.row]) > 25);
      return {
        label: this.label(best.row), lat: this.lat[best.row], lon: this.lon[best.row], via: 'index',
        // The record names a district this index doesn't know, and the name isn't unique: worth checking.
        ...((rivals.length > 0 || (best.loose > 0 && rows.length > 1)) && { guess: true }),
      };
    }
    return state ? this.findCounty(part, state) : undefined;
  }
}

function countyLabel(name: string, state: string): string {
  if (/(county|parish|borough|area|city|municipality|district)$/i.test(name) || state === 'DC' || state === 'PR') return name;
  return state === 'LA' ? `${name} Parish` : state === 'AK' ? name : `${name} County`;
}

function dedupe(hits: PlaceHit[]): PlaceHit[] {
  const seen = new Set<string>();
  return hits.filter((h) => !seen.has(h.label) && seen.add(h.label));
}

/** Kilometres between two points. */
export function distance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
