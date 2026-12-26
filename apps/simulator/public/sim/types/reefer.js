// Small refrigerated electric vehicles, as used for deliveries in Indian cities: mini-trucks and cargo three-wheelers.
// They drive rounds from a depot, with cargo that must stay cold. "Reefer" is the usual word for a refrigerated vehicle.
import { Vehicle, clamp, distanceKm, round, ROAD_FACTOR, STEP_S } from '../core.js';

// Products and the temperature range each must stay in (°C).
export const PRODUCTS = {
  frozen: { label: 'frozen food', min: -30, max: -15, setpoint: -21, k: 0.4, doorS: [30, 70] },
  dairy: { label: 'dairy', min: 0, max: 6, setpoint: 3, k: 0.5, doorS: [30, 90] },
  fish: { label: 'fresh fish and meat', min: 0, max: 5, setpoint: 2, k: 0.5, doorS: [30, 90] },
};
// Battery, top speed and charging follow the Tata Ace EV 1000 and the Euler HiLoad EV (see README).
// Estimated: maxLoadKg (published payload minus about 230 kg for the cooled box and its unit), massKg (with box and driver), cdA, boxM2, cooling.
// planKwhPerKm is what a careful driver expects to use, about 30% more than these vehicles need on average here.
export const MODELS = {
  mini_truck: { label: 'Electric mini-truck', batteryKwh: 21.3, acKw: 3.3, dcPeakKw: 11.5, topKmh: 60, planKwhPerKm: 0.2, massKg: 1440, maxLoadKg: 750, cdA: 1.9, crr: 0.012, boxM2: 17, cooling: 0.75 },
  three_wheeler: { label: 'Electric cargo three-wheeler', batteryKwh: 13, acKw: 3.3, dcPeakKw: 15, topKmh: 45, planKwhPerKm: 0.13, massKg: 950, maxLoadKg: 450, cdA: 1.4, crr: 0.012, boxM2: 14, cooling: 0.6 },
};
// Frozen food needs the most cooling, so it goes in the bigger vehicle.
const KINDS = [[MODELS.mini_truck, PRODUCTS.frozen], [MODELS.three_wheeler, PRODUCTS.dairy], [MODELS.three_wheeler, PRODUCTS.fish]];
const SHIFTS = [[6, 14], [8, 17], [9, 18], [13, 21.5]];
const LOAD_ABOVE = 55; // battery % needed before starting a round
const RESERVE = 12; // battery % a driver wants left when back at the depot

// Heat, per m² of box surface. A smaller box holds less air and loses less cold through its door.
const AIR_J_PER_K_M2 = 2500; // air plus the inner lining
const AIR_CARGO_W_PER_K_M2 = 3.7;
const DOOR_W_PER_K_M2 = 7.7;
const FAN_W = 50;
const HEATER_W = 600; // units can also heat

/** DC fast-charging power: full speed to 40%, then it tapers like a real battery. */
export function dcChargeKw(model, soc) {
  if (soc < 40) return model.dcPeakKw;
  if (soc < 80) return model.dcPeakKw * (1 - 0.6 * ((soc - 40) / 40));
  return model.dcPeakKw * Math.max(0.05, 0.4 * (1 - (soc - 80) / 20));
}
const acChargeKw = (model, soc) => (soc < 95 ? model.acKw : model.acKw * Math.max(0.15, (100 - soc) / 5));
/** Cooling output in watts of a Thermo King E-200: 1958 W with a 0 °C box, 1071 W at -20 °C. Smaller units give a share of this. */
export const coolingW = (boxC) => clamp(1958 + 44 * boxC, 500, 2300);
const coolingCop = (boxC) => clamp(1.23 + 0.02 * boxC, 0.75, 1.35);
const LIGHTS = 1.2; // cities list average speeds including stops, so between traffic lights vehicles drive this much faster

export class Reefer extends Vehicle {
  static label = 'Refrigerated EVs';
  static faults = {
    fridge_failure: 'Fridge stops working',
    door_open: 'Cargo door left open',
    battery_drain: 'Battery drains too fast',
    charger_fault: 'Charger stops working',
    signal_lost: 'Tracker loses signal',
  };
  static chart = { key: 'fridge_temp_c', label: 'Fridge air', unit: '°C' };

  constructor(fleet, index, seed) {
    super(fleet, index, seed);
    const r = this.rand;
    [this.model, this.product] = KINDS[index % KINDS.length];
    this.setShift(SHIFTS[index % SHIFTS.length]);
    this.healthPct = r.range(84, 100); // battery ageing
    this.soc = r.range(60, 100);
    this.odometerKm = r.range(4000, 45000);
    this.at(this.city.depot);
    this.airC = 25; this.cargoC = null; this.cargoKg = 0;
    this.fridgeOn = false; this.compressorOn = false; this.heaterOn = false; this.doorOpen = false; this.fridgeKw = 0;
    this.status = 'charging'; this.doorS = 0;
  }

  get atDepot() { return this.status === 'charging' || this.status === 'loading' || this.status === 'parked'; }

  arriveAtDepot() {
    this.at(this.city.depot);
    this.speed = 0; this.leg = null; this.target = null; this.status = 'charging';
    this.cargoKg = 0; this.cargoC = null; // anything left is unloaded
  }

  /** Enough battery to drive there and then back to the depot? */
  canReach(place) {
    const km = (distanceKm(this, place) + distanceKm(place, this.city.depot)) * ROAD_FACTOR;
    const usable = (this.model.batteryKwh * this.healthPct) / 100;
    return this.soc - ((km * this.model.planKwhPerKm) / usable) * 100 > RESERVE;
  }

  /** Drive to a nearby area. Returns false if the battery is too low for any of them. */
  nextStop() {
    const near = this.city.areas.filter((p) => distanceKm(this, p) > 0.5 && this.canReach(p))
      .sort((a, b) => distanceKm(this, a) - distanceKm(this, b));
    if (!near.length) return false;
    this.goTo(this.rand.pick(near.slice(0, 4)), 'driving'); // rounds serve nearby areas, not the whole city
    return true;
  }

  act(ms, hour) {
    const r = this.rand;
    const onShift = this.isOnShift(hour);
    this.timerS -= STEP_S; this.doorS -= STEP_S;
    if (this.status === 'driving' || this.status === 'returning') {
      const cruise = (this.isRushHour(hour) ? this.city.traffic.rushKmh : this.city.traffic.normalKmh) * LIGHTS + (this.leg.km > 8 ? 5 : 0);
      if (this.move(cruise, { top: this.model.topKmh, wobble: 3, lightChance: 0.05 })) {
        if (this.status === 'returning') this.arriveAtDepot();
        else { this.status = 'delivering'; this.timerS = r.range(4, 11) * 60; this.doorS = r.range(...this.product.doorS); }
      }
    } else if (this.status === 'delivering') {
      if (this.timerS <= 0) {
        this.cargoKg *= 1 - 1 / this.stopsLeft;
        this.stopsLeft -= 1;
        if (this.stopsLeft < 1) this.cargoC = null; // empty
        if (this.stopsLeft < 1 || !onShift || !this.nextStop()) this.goTo(this.city.depot, 'returning');
      }
    } else if (this.status === 'loading') {
      if (this.timerS <= 0) this.nextStop(); // if nothing is in reach yet, keep charging
    } else if (this.status === 'stranded') {
      if (this.timerS <= 0) this.arriveAtDepot(); // recovery truck
    } else { // charging or parked at the depot
      const preparing = hour >= this.shift[0] - 1 && hour < this.shift[0];
      if (preparing || (onShift && hour < this.shift[1] - 1.5)) {
        this.fridgeOn = true; // reach the right temperature while plugged in
        if (onShift && Math.abs(this.airC - this.product.setpoint) < 2.5 && this.soc >= LOAD_ABOVE) {
          this.cargoKg = this.model.maxLoadKg * r.range(0.5, 0.95);
          this.cargoC = this.product.setpoint + r.range(-0.4, 0.6);
          this.stopsLeft = 5 + Math.floor(r() * 4);
          this.status = 'loading'; this.timerS = r.range(12, 25) * 60; this.doorS = 60;
        }
      } else if (!onShift) { this.fridgeOn = false; this.cargoC = null; this.cargoKg = 0; }
    }
    this.doorOpen = this.fault('door_open') || ((this.status === 'delivering' || this.status === 'loading') && this.doorS > 0);
  }

  fridge(hour) {
    const p = this.product;
    const { boxM2, cooling: unit } = this.model;
    const powered = this.fridgeOn && this.soc > 0;
    if (!powered) { this.compressorOn = false; this.heaterOn = false; } else {
      if (this.airC > p.setpoint + 0.8) this.compressorOn = true;
      if (this.airC < p.setpoint - 0.8) this.compressorOn = false;
      if (this.airC < p.setpoint - 1.3) this.heaterOn = true;
      if (this.airC > p.setpoint) this.heaterOn = false;
    }
    const works = !this.fault('fridge_failure');
    const cooling = this.compressorOn && works;
    const heating = this.heaterOn && works;
    let heatW = p.k * boxM2 * (this.outsideC - this.airC); // through the walls
    if (hour > 8 && hour < 17) heatW += 2.7 * boxM2; // sun on the roof
    if (this.doorOpen) heatW += DOOR_W_PER_K_M2 * boxM2 * (this.outsideC - this.airC);
    if (heating) heatW += HEATER_W;
    const pumpedW = cooling ? unit * coolingW(this.airC) : 0;
    this.fridgeKw = (cooling ? pumpedW / coolingCop(this.airC) : 0) / 1000 + (heating ? HEATER_W : 0) / 1000 + (powered ? FAN_W : 0) / 1000;
    if (this.cargoC !== null) { // cargo changes temperature much more slowly than air
      const flow = AIR_CARGO_W_PER_K_M2 * boxM2 * (this.cargoC - this.airC);
      heatW += flow;
      this.cargoC -= (flow * STEP_S) / (Math.max(40, this.cargoKg) * 3200);
    }
    this.airC += ((heatW - pumpedW) * STEP_S) / (AIR_J_PER_K_M2 * boxM2);
  }

  energy(before, hour) {
    this.fridge(hour);
    const m = this.model;
    const wheelW = this.wheelW({ massKg: m.massKg + this.cargoKg, cdA: m.cdA, crr: m.crr, efficiency: 0.85, regen: 0.6 }, before);
    const awake = !this.atDepot;
    let useKw = (wheelW > 0 ? (wheelW / 1000) * this.coldPenalty() : wheelW / 1000) + (awake ? 0.15 : 0.03) + this.fridgeKw;
    if (this.fault('battery_drain') && awake) useKw += 4;
    this.chargeKw = 0;
    const plugged = this.atDepot && !this.fault('charger_fault');
    if (plugged) useKw = 0; // depot power runs the fridge
    if (plugged && this.soc < 100) {
      this.chargeKw = this.isOnShift(hour) && this.soc < 80 ? dcChargeKw(m, this.soc) : acChargeKw(m, this.soc);
    }
    this.usedKwh += (useKw * STEP_S) / 3600;
    const usable = (m.batteryKwh * this.healthPct) / 100;
    this.soc = clamp(this.soc + (((this.chargeKw - useKw) * STEP_S) / 3600 / usable) * 100, 0, 100);
    if (this.status === 'charging' && this.soc >= 99.9) this.status = 'parked';
    if (this.status === 'parked' && this.soc < 99) this.status = 'charging';
    if (this.soc <= 0 && awake && this.status !== 'stranded') { this.status = 'stranded'; this.speed = 0; this.timerS = 90 * 60; }
  }

  sensors() {
    const n = this.noise;
    return {
      battery_health_pct: Math.round(this.healthPct),
      fridge_on: this.fridgeOn,
      fridge_setpoint_c: this.product.setpoint,
      fridge_temp_c: round(this.airC + n.gauss() * 0.12, 1),
      cargo_temp_c: this.cargoC === null ? null : round(this.cargoC + n.gauss() * 0.05, 1),
      fridge_power_kw: round(this.fridgeKw, 2),
      door_open: this.doorOpen,
      load_kg: Math.round(this.cargoKg),
    };
  }

  details() {
    const p = this.product;
    return { model: this.model.label, battery_kwh: this.model.batteryKwh, max_load_kg: this.model.maxLoadKg, summary: `carrying ${p.label}`, safe: [p.min, p.max] };
  }

  static alerts(info, r) {
    const { cargo_temp_c: cargo, fridge_temp_c: air } = r.sensors;
    const [min, max] = info.safe;
    const out = [];
    if (r.status === 'stranded') out.push('Battery empty');
    else if (r.battery_pct < 20 && r.charge_power_kw === 0) out.push('Low battery');
    if (cargo !== null) {
      if (cargo > max) out.push('Cargo too warm');
      else if (cargo < min) out.push('Cargo too cold');
      else if (air > max + 4) out.push('Fridge warming');
    }
    return out;
  }
}
