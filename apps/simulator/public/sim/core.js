// What every vehicle type shares: the clock, movement, location, faults and the common reading fields.
// The simulation moves in fixed 10-second steps. How often vehicles report never changes how they behave.
import { utcOffsetMs } from './cities.js';

export const STEP_S = 10;
const DAY_MS = 86_400_000;
export const ROAD_FACTOR = 1.35; // roads are longer than straight lines

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

/** Seeded random numbers, so the same settings always give the same fleet. */
export function rng(text) {
  let a = 2166136261;
  for (const c of text) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.pick = (list) => list[Math.floor(next() * list.length)];
  next.gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return next;
}

export function distanceKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Base class. A type fills in: act(), energy(), sensors(), details(), and the static fields its file lists. */
export class Vehicle {
  constructor(fleet, index, seed) {
    this.fleet = fleet;
    this.city = { ...fleet.cityData, ...fleet.cityData.zones[fleet.zone] }; // city facts plus the depot, stores and areas of its zone
    this.id = `${fleet.id}-${String(index + 1).padStart(3, '0')}`;
    this.rand = rng(`${seed}/${this.id}`);
    this.noise = rng(`${seed}/${this.id}/sensors`); // separate, so reporting more often changes nothing else
    this.odometerKm = 0; this.speed = 0; this.soc = 80; this.usedKwh = 0; this.chargeKw = 0;
    this.leg = null; this.target = null; this.lightS = 0; this.timerS = 0; this.day = null;
    this.faults = new Map(); // fault -> end time in ms
    this.clockShiftMs = 0; // for demos: moves the vehicle's working day, never the times it reports
  }

  setShift([start, end]) { this.shift = [start + this.rand.range(-0.25, 0.25), end + this.rand.range(-0.25, 0.25)]; }
  /** Shifts may run past midnight: [15, 26] means 15:00 to 02:00. */
  isOnShift(hour) { return (hour >= this.shift[0] && hour < this.shift[1]) || hour + 24 < this.shift[1]; }
  isRushHour(hour) { return this.city.traffic.rushHours.some(([from, to]) => hour >= from && hour < to); }
  fault(type) { return this.faults.has(type); }
  at(place) { this.lat = place.lat; this.lon = place.lon; }

  goTo(target, status) {
    const from = { lat: this.lat, lon: this.lon };
    this.target = target; this.status = status;
    this.leg = { from, km: Math.max(0.2, distanceKm(from, target) * ROAD_FACTOR), done: 0 };
  }

  /** Move for one step at about cruiseKmh, stopping at traffic lights. Returns true on arrival. */
  move(cruiseKmh, { top, wobble, lightChance }) {
    const r = this.rand;
    if (this.lightS > 0) { this.lightS -= STEP_S; this.speed = 0; return false; }
    this.speed = clamp(this.speed + (cruiseKmh - this.speed) * 0.45 + r.gauss() * wobble, Math.min(4, cruiseKmh), top);
    if (r() < lightChance) this.lightS = r.range(10, 60);
    const km = (this.speed * STEP_S) / 3600;
    this.leg.done += km; this.odometerKm += km;
    const f = Math.min(1, this.leg.done / this.leg.km);
    this.lat = this.leg.from.lat + (this.target.lat - this.leg.from.lat) * f;
    this.lon = this.leg.from.lon + (this.target.lon - this.leg.from.lon) * f;
    if (f < 1) return false;
    this.speed = 0;
    return true;
  }

  /** Power at the wheels in watts, from air drag, rolling, and speeding up or braking. */
  wheelW({ massKg, cdA, crr, efficiency, regen }, before) {
    const v = this.speed / 3.6;
    const steady = v > 0 ? (0.6 * cdA * v ** 2 + massKg * 9.81 * crr) * v : 0;
    const kinetic = (0.5 * massKg * (v ** 2 - (before / 3.6) ** 2)) / STEP_S;
    return (steady + Math.max(0, kinetic)) / efficiency + Math.min(0, kinetic) * regen;
  }

  /** Batteries hold less in the cold: about 20% less at -5 °C. */
  coldPenalty() { return 1 + 0.01 * clamp(20 - this.outsideC, 0, 30); }

  step(ms) {
    const local = ms + utcOffsetMs(this.city, ms) + this.clockShiftMs;
    const day = Math.floor(local / DAY_MS);
    const hour = (local % DAY_MS) / 3_600_000;
    if (day !== this.day) {
      this.day = day;
      this.weather = this.rand.range(-1.5, 1.5);
      this.month = new Date(local).getUTCMonth();
      this.scheduled = null;
      if (this.rand() < 0.15) { // now and then something goes wrong by itself
        const start = ms + (this.rand.range(this.shift[0] + 1, Math.min(23, this.shift[1] - 1)) - hour) * 3_600_000;
        this.scheduled = { type: this.rand.pick(Object.keys(this.constructor.faults)), start, end: start + this.rand.range(20, 60) * 60_000 };
      }
      this.newDay?.();
    }
    if (this.scheduled && ms >= this.scheduled.start) {
      this.faults.set(this.scheduled.type, this.scheduled.end);
      this.scheduled = null;
    }
    for (const [type, end] of this.faults) if (ms >= end) this.faults.delete(type);
    const [min, max] = this.city.monthlyTempsC[this.month];
    this.outsideC = (min + max) / 2 + ((max - min) / 2) * Math.cos(((hour - 14.5) / 24) * 2 * Math.PI) + this.weather;

    const before = this.speed;
    this.act(ms, hour);
    this.energy(before, hour);
  }

  reading(ms) {
    const n = this.noise;
    return {
      vehicle_id: this.id,
      fleet_id: this.fleet.id,
      type: this.fleet.type,
      time: new Date(ms).toISOString(),
      status: this.status,
      lat: round(this.lat + n.gauss() * 0.00003, 5),
      lon: round(this.lon + n.gauss() * 0.00003, 5),
      destination: this.target ? this.target.name : null,
      speed_kmh: round(this.speed, 0),
      odometer_km: round(this.odometerKm, 1),
      battery_pct: round(this.soc, 1),
      charge_power_kw: round(this.chargeKw, 1),
      outside_temp_c: round(this.outsideC + n.gauss() * 0.15, 1),
      sensors: this.sensors(ms), // what differs between vehicle types
    };
  }

  info() {
    return { vehicle_id: this.id, fleet_id: this.fleet.id, fleet: this.fleet.name, type: this.fleet.type, city_id: this.fleet.city, city: this.city.name, time_zone: this.city.timeZone, ...this.details() };
  }
}
