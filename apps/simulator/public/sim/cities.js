// Reads the cities from data/cities.json and checks them. To add a city, edit the data files, not this code (see README).
import cityData from './data/cities.json' with { type: 'json' };

export const CITIES = cityData;

const isNumber = (x, lo, hi) => typeof x === 'number' && x >= lo && x <= hi;
const isRange = (x, lo, hi) => Array.isArray(x) && x.length === 2 && isNumber(x[0], lo, hi) && isNumber(x[1], lo, hi) && x[0] < x[1];
const isPlace = (p) => Boolean(p?.name) && isNumber(p.lat, -90, 90) && isNumber(p.lon, -180, 180);
const isTimeZone = (name) => { try { new Intl.DateTimeFormat('en-GB', { timeZone: name }); return Boolean(name); } catch { return false; } };
const MAX_KM = 25; // from the depot. Farther is out of battery range, and it also catches swapped or mistyped numbers
const near = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((b.lat * Math.PI) / 180)) * 111 < MAX_KM;

/** Everything wrong with one city, in plain words. An empty list means it is fine. */
export function cityProblems(id, city) {
  const out = [];
  const check = (ok, text) => { if (!ok) out.push(`city "${id}": ${text}`); };
  check(/^[a-z0-9_]+$/.test(id), 'the id may use only small letters, numbers and _');
  check(city.name, 'name is missing');
  check(isTimeZone(city.timeZone), 'timeZone must be a name such as "Asia/Kolkata"');
  check(Array.isArray(city.monthlyTempsC) && city.monthlyTempsC.length === 12 && city.monthlyTempsC.every((m) => isRange(m, -50, 55)), 'monthlyTempsC needs 12 pairs of [min, max], January first');
  const t = city.traffic ?? {};
  check(isNumber(t.rushKmh, 5, 60) && isNumber(t.normalKmh, 5, 60), 'traffic needs rushKmh and normalKmh, each from 5 to 60');
  check(Array.isArray(t.rushHours) && t.rushHours.every((h) => isRange(h, 0, 24)), 'traffic.rushHours needs pairs such as [8, 11]');
  const zones = Object.entries(city.zones ?? {});
  check(zones.length > 0, 'at least one zone is needed');
  for (const [name, z] of zones) {
    if (!isPlace(z.depot)) { check(false, `zone "${name}" needs a depot with name, lat and lon`); continue; }
    for (const [what, least] of [['stores', 1], ['areas', 3]]) {
      const list = Array.isArray(z[what]) ? z[what] : [];
      check(list.length >= least, `zone "${name}" needs at least ${least} ${what}`);
      for (const p of list) check(isPlace(p) && near(p, z.depot), `zone "${name}": check lat and lon of "${p?.name}" in ${what}. It must be within ${MAX_KM} km of the depot`);
    }
  }
  return out;
}

const HOUR_MS = 3_600_000;
const offsets = new Map();
/** UTC offset in ms, including daylight saving. Cached per hour because the lookup is slow. */
export function utcOffsetMs(city, ms) {
  const hour = Math.floor(ms / HOUR_MS);
  const key = `${city.timeZone}|${hour}`;
  if (!offsets.has(key)) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: city.timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
    }).formatToParts(hour * HOUR_MS).map((x) => [x.type, x.value]));
    if (offsets.size > 5000) offsets.clear();
    offsets.set(key, Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - hour * HOUR_MS);
  }
  return offsets.get(key);
}
