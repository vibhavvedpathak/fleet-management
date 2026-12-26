// Delivery e-bikes for quick commerce: short trips from a neighbourhood store, with battery swaps.
import { Vehicle, clamp, round, STEP_S } from '../core.js';

const STYLES = {
  // Low-speed electric scooter, like the Yulu DeX that Indian delivery riders rent.
  // Published: 25 km/h, about 50 km per battery, 15 kg carrier, 3-4 min swaps. Estimated: the rest.
  low_speed: {
    label: 'Low-speed e-bike', batteryKwh: 0.85, massKg: 55, riderKg: 68, cdA: 0.7, crr: 0.018, cruise: 23, maxLoadKg: 15, orderKg: [0.5, 8],
    shifts: [[6, 17], [9, 20], [12, 23], [15, 26]], tripKm: [0.5, 2], swapMin: [3, 4],
  },
};
const SWAP_BELOW = 20; // riders swap the battery at the store below this %
const PARK_ABOVE = 60; // at the end of a shift they swap below this %, so the bike is ready for the next one

/** Average wait for the next order in minutes: short at meal times and in the evening. */
const orderGapMin = (hour) => ((hour >= 8 && hour < 11) || (hour >= 18 && hour < 22) ? 1.5 : 4);

export class EBike extends Vehicle {
  static label = 'E-bikes';
  static faults = {
    battery_overheat: 'Battery overheats',
    battery_drain: 'Battery drains too fast',
    flat_tyre: 'Flat tyre',
    signal_lost: 'Tracker loses signal',
  };
  static chart = { key: 'battery_temp_c', label: 'Battery temperature', unit: '°C' };

  constructor(fleet, index, seed) {
    super(fleet, index, seed);
    const r = this.rand;
    this.style = STYLES[fleet.style ?? 'low_speed'];
    this.home = this.city.stores[index % this.city.stores.length];
    this.at(this.home);
    this.setShift(this.style.shifts[index % this.style.shifts.length]);
    this.odometerKm = r.range(800, 14000);
    this.soc = r.range(PARK_ABOVE, 100);
    this.status = 'parked';
    this.order = null; this.deliveries = 0; this.motorKw = 0;
    this.batteryC = 20;
    this.newBattery();
  }

  newBattery() {
    this.batteryId = `${this.fleet.id}-b${String(Math.floor(this.rand() * 9000) + 1000)}`;
    this.batteryHealth = this.rand.range(82, 100);
  }

  newDay() { this.deliveries = 0; }

  waitForOrder(hour) {
    this.status = 'waiting'; this.target = null; this.leg = null; this.order = null;
    this.timerS = clamp(-Math.log(1 - this.rand()) * orderGapMin(hour), 0.3, 15) * 60;
  }

  startSwap() { this.status = 'swapping'; this.timerS = this.rand.range(...this.style.swapMin) * 60; }

  act(ms, hour) {
    const r = this.rand;
    if (this.fault('flat_tyre') && this.status !== 'parked') {
      if (this.status !== 'broken_down') { this.resume = this.status; this.status = 'broken_down'; }
      this.speed = 0;
      return;
    }
    if (this.status === 'broken_down') this.status = this.resume;

    this.timerS -= STEP_S;
    if (this.status === 'riding' || this.status === 'returning') {
      const traffic = this.isRushHour(hour) ? 0.85 : 1;
      const cruise = this.soc > 0 ? this.style.cruise * traffic : 5; // empty battery: the rider pushes
      if (this.move(cruise, { top: this.soc > 0 ? 25 : 6, wobble: 2, lightChance: 0.04 })) {
        if (this.status === 'riding') { this.status = 'handover'; this.timerS = r.range(1.5, 4) * 60; } else { this.at(this.home); this.waitForOrder(hour); }
      }
    } else if (this.status === 'handover') {
      if (this.timerS <= 0) { this.deliveries += 1; this.order = null; this.goTo(this.home, 'returning'); }
    } else if (this.status === 'swapping') {
      if (this.timerS <= 0) { this.newBattery(); this.soc = r.range(95, 100); this.batteryC = r.range(22, 28); this.waitForOrder(hour); }
    } else if (this.status === 'packing') {
      if (this.timerS <= 0) this.goTo(this.order.to, 'riding');
    } else if (!this.isOnShift(hour)) {
      if (this.status !== 'parked' && this.soc < PARK_ABOVE) this.startSwap(); else this.status = 'parked';
    } else if (this.status === 'parked') {
      this.waitForOrder(hour);
    } else if (this.soc < SWAP_BELOW) {
      this.startSwap();
    } else if (this.timerS <= 0) { // an order came in
      const angle = r.range(0, 2 * Math.PI);
      const km = r.range(...this.style.tripKm);
      const to = {
        name: `customer near ${this.home.name.replace(' store', '')}`,
        lat: this.home.lat + (km / 111) * Math.sin(angle),
        lon: this.home.lon + (km / (111 * Math.cos((this.home.lat * Math.PI) / 180))) * Math.cos(angle),
      };
      this.order = { id: `ord-${Math.floor(r() * 1e6).toString().padStart(6, '0')}`, placed: ms, kg: r.range(...this.style.orderKg), to };
      this.status = 'packing'; this.timerS = r.range(1.5, 3.5) * 60;
    }
  }

  energy(before) {
    const s = this.style;
    const riding = this.status === 'riding' || this.status === 'returning';
    const massKg = s.massKg + s.riderKg + (this.order ? this.order.kg : 0);
    const wheelW = this.wheelW({ massKg, cdA: s.cdA, crr: s.crr, efficiency: 0.78, regen: 0 }, before);
    this.motorKw = this.soc > 0 ? wheelW / 1000 : 0;
    let useKw = this.motorKw * this.coldPenalty() + (this.status === 'parked' ? 0.0003 : 0.006); // tracker and lights
    if (this.fault('battery_drain') && this.status !== 'parked') useKw += 0.5;
    const kwh = (useKw * STEP_S) / 3600;
    if (riding) this.usedKwh += kwh;
    this.soc = clamp(this.soc - (kwh / ((s.batteryKwh * this.batteryHealth) / 100)) * 100, 0, 100);
    // The battery warms with use and drifts toward the outside temperature.
    const settle = this.outsideC + this.motorKw * 35 + (this.fault('battery_overheat') ? 55 : 0);
    this.batteryC += (settle - this.batteryC) * (STEP_S / 1500);
  }

  sensors(ms) {
    return {
      battery_id: this.batteryId,
      battery_temp_c: round(this.batteryC + this.noise.gauss() * 0.2, 1),
      motor_power_w: Math.round(this.motorKw * 1000),
      locked: this.status === 'parked',
      order_id: this.order ? this.order.id : null,
      order_age_min: this.order ? round((ms - this.order.placed) / 60_000, 1) : null,
      load_kg: this.order ? round(this.order.kg, 1) : 0,
      deliveries_today: this.deliveries,
    };
  }

  details() {
    return { model: this.style.label, battery_kwh: this.style.batteryKwh, max_load_kg: this.style.maxLoadKg, summary: `delivering groceries from the ${this.home.name}`, safe: [0, 45] };
  }

  static alerts(info, r) {
    const s = r.sensors;
    const out = [];
    if (r.status === 'broken_down') out.push('Broken down');
    if (r.battery_pct <= 0) out.push('Battery empty');
    else if (r.battery_pct < 10) out.push('Low battery');
    if (s.battery_temp_c > info.safe[1]) out.push('Battery too hot');
    if (s.order_age_min > 25) out.push('Order late');
    return out;
  }
}
