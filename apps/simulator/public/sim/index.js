// The simulator: builds the fleets and runs them against the real clock.
// To add a vehicle type, write a file in ./types that extends Vehicle and add it to TYPES.
import { STEP_S } from './core.js';
import { CITIES, cityProblems, utcOffsetMs } from './cities.js';
import { FLEETS } from './fleets.js';
import { EBike } from './types/ebike.js';
import { Reefer } from './types/reefer.js';

export const TYPES = { ebike: EBike, reefer: Reefer };

/** Stop with a clear message if the data files have a mistake. */
function checkData(cities, fleets) {
  const out = Object.entries(cities).flatMap(([id, city]) => cityProblems(id, city));
  const seen = new Set();
  for (const f of fleets) {
    const check = (ok, text) => { if (!ok) out.push(`fleet "${f.id}": ${text}`); };
    check(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.id ?? ''), 'the id may use only small letters, numbers and -');
    check(!seen.has(f.id), 'this id is used twice');
    seen.add(f.id);
    check(f.name, 'name is missing');
    check(Object.hasOwn(TYPES, f.type), `type must be one of: ${Object.keys(TYPES).join(', ')}`);
    check(Object.hasOwn(cities, f.city), `there is no city "${f.city}"`);
    if (Object.hasOwn(cities, f.city)) check(Object.hasOwn(cities[f.city].zones ?? {}, f.zone), `city "${f.city}" has no zone "${f.zone}"`);
    check(Number.isInteger(f.count) && f.count > 0, 'count must be a whole number above 0');
  }
  if (out.length) throw new RangeError(`Please correct the data files:\n- ${out.join('\n- ')}`);
}

export class Simulator {
  constructor({ cities = CITIES, fleets = FLEETS, scale = 1, seed = 42, intervalS = 60, startMs = Date.now() } = {}) {
    if (!(scale > 0)) throw new RangeError('scale must be above 0');
    checkData(cities, fleets);
    this.vehicles = fleets.flatMap((f) => Array.from({ length: Math.max(1, Math.round(f.count * scale)) }, (_, i) => new TYPES[f.type]({ ...f, cityData: cities[f.city] }, i, seed)));
    this.byId = new Map(this.vehicles.map((v) => [v.id, v]));
    this.now = Math.floor(startMs / 1000 / STEP_S) * STEP_S * 1000;
    this.setInterval(intervalS);
  }

  /** For demos at night: vehicles behave as if it were `hour` o'clock in their city at `nowMs`. Reported times stay real. */
  setLocalHour(hour, nowMs) {
    if (!(hour >= 0 && hour < 24)) throw new RangeError('start hour must be from 0 to 23');
    const day = 86_400_000;
    for (const v of this.vehicles) {
      const shift = hour * 3_600_000 - ((nowMs + utcOffsetMs(v.city, nowMs)) % day);
      v.clockShiftMs = shift > day / 2 ? shift - day : shift < -day / 2 ? shift + day : shift;
    }
  }

  /** Start 36 hours or more in the past, at a fixed hour, so vehicles are mid-shift "now" and charts have history. */
  static warmStart(nowMs) { return (Math.floor(nowMs / 86_400_000) - 1) * 86_400_000 - 12 * 3_600_000; }

  setInterval(seconds) {
    if (!Number.isInteger(seconds) || seconds < STEP_S || seconds > 3600 || seconds % STEP_S) {
      throw new RangeError(`interval must be a multiple of ${STEP_S} seconds, from ${STEP_S} to 3600`);
    }
    this.intervalS = seconds;
  }

  /** Run up to a real time, calling onReading for every reading due on the way. */
  advanceTo(ms, onReading) {
    while (this.now + STEP_S * 1000 <= ms) {
      this.now += STEP_S * 1000;
      const due = this.now % (this.intervalS * 1000) === 0;
      for (const v of this.vehicles) {
        v.step(this.now);
        if (due && onReading && !v.fault('signal_lost')) onReading(v.reading(this.now));
      }
    }
  }

  find(id) {
    const v = this.byId.get(id);
    if (!v) throw new RangeError(`unknown vehicle: ${id}`);
    return v;
  }

  setFault(id, type, minutes = 45) {
    const v = this.find(id);
    if (!Object.hasOwn(v.constructor.faults, type)) throw new RangeError(`unknown fault for ${id}: ${type}`);
    if (!(minutes > 0 && minutes <= 1440)) throw new RangeError('minutes must be between 0 and 1440');
    v.faults.set(type, this.now + minutes * 60_000);
  }

  clearFaults(id) { this.find(id).faults.clear(); }

  info() { return this.vehicles.map((v) => v.info()); }
}

/** Simple rules an app would run on readings. They use only what the vehicle sent. */
export function alertsFor(info, reading, nowMs, intervalS) {
  if (!reading) return ['No data yet'];
  const out = nowMs - Date.parse(reading.time) > intervalS * 2500 ? ['No signal'] : [];
  return out.concat(TYPES[info.type].alerts(info, reading));
}
