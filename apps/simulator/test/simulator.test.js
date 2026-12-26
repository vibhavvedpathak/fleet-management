import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulator, alertsFor } from '../public/sim/index.js';
import { FLEETS } from '../public/sim/fleets.js';
import { STEP_S } from '../public/sim/core.js';
import { CITIES, utcOffsetMs } from '../public/sim/cities.js';
import { MODELS, dcChargeKw } from '../public/sim/types/reefer.js';

const START = Date.parse('2026-12-20T00:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

test('readings arrive exactly on the interval, and the interval does not change behaviour', () => {
  const run = (intervalS) => {
    const sim = new Simulator({ intervalS, startMs: START });
    const times = [];
    sim.advanceTo(START + DAY, (r) => times.push(Date.parse(r.time)));
    assert.ok(times.length > 1000 && times.every((t) => t % (intervalS * 1000) === 0));
    return sim.vehicles.map((v) => [v.soc, v.lat, v.odometerKm]);
  };
  assert.deepEqual(run(60), run(300));
});

test('local time is right, also for places with daylight saving', () => {
  assert.equal(utcOffsetMs({ timeZone: 'America/New_York' }, Date.parse('2026-12-20T12:00Z')), -5 * HOUR);
  assert.equal(utcOffsetMs({ timeZone: 'America/New_York' }, Date.parse('2026-07-20T12:00Z')), -4 * HOUR);
  assert.equal(utcOffsetMs(CITIES.mumbai, START), 5.5 * HOUR);
});

test('three days: values are physical, gradual, and match real-world use', () => {
  const sim = new Simulator({ scale: 3, startMs: START });
  const odo = new Map(sim.vehicles.map((v) => [v.id, v.odometerKm]));
  const last = {}; const faulty = new Set(); const packs = {};
  sim.advanceTo(START + 3 * DAY, (r) => {
    const v = sim.find(r.vehicle_id);
    const p = last[v.id];
    if (v.faults.size) faulty.add(v.id);
    assert.ok(r.battery_pct >= 0 && r.battery_pct <= 100);
    if (r.type === 'ebike') {
      assert.ok(r.speed_kmh <= 25);
      (packs[v.id] ??= new Set()).add(r.sensors.battery_id);
    } else if (!faulty.has(v.id) && r.sensors.cargo_temp_c !== null) {
      assert.ok(r.sensors.cargo_temp_c >= v.product.min && r.sensors.cargo_temp_c <= v.product.max, `${v.id} ${r.time}`);
    }
    const swapped = p && p.sensors.battery_id !== r.sensors.battery_id;
    if (p && !swapped && Date.parse(r.time) - Date.parse(p.time) === 60_000) {
      assert.ok(Math.abs(r.battery_pct - p.battery_pct) < 3, `${v.id} battery jumped at ${r.time}`);
    }
    last[v.id] = r;
  });
  const rate = {};
  for (const v of sim.vehicles) {
    if (faulty.has(v.id)) continue;
    const perKm = (1000 * v.usedKwh) / (v.odometerKm - odo.get(v.id));
    (rate[v.fleet.type] ??= []).push(perKm);
  }
  const between = (id, lo, hi) => assert.ok(rate[id].length && rate[id].every((x) => x > lo && x < hi), `${id} ${rate[id]}`);
  between('ebike', 11, 20); // Wh per km
  between('reefer', 90, 240);
  for (const v of sim.vehicles.filter((x) => x.fleet.id === 'west-bike')) {
    const range = (v.style.batteryKwh * 1000) / 15;
    assert.ok(range > 45 && range < 65); // published: about 50 km per battery
    assert.ok(packs[v.id].size >= 5, `${v.id} swapped ${packs[v.id].size - 1} times in 3 days`);
  }
});

test('mini-truck 10-80% fast charge is close to the published 105 minutes', () => {
  const m = MODELS.mini_truck;
  let soc = 10; let s = 0;
  while (soc < 80) { soc += ((dcChargeKw(m, soc) * STEP_S) / 3600 / m.batteryKwh) * 100; s += STEP_S; }
  assert.ok(s / 60 > 90 && s / 60 < 120, `${s / 60} min`);
});

test('faults do what they say', () => {
  const run = (id, type) => {
    const at = START + 6 * HOUR; // 11:30 in Mumbai
    const sim = new Simulator({ startMs: START - DAY });
    sim.advanceTo(START - DAY + 20 * HOUR);
    const v = sim.find(id);
    sim.advanceTo(at - 5 * HOUR);
    v.scheduled = null; v.faults.clear(); // only the tested fault
    sim.advanceTo(at);
    const km = v.odometerKm;
    if (type) sim.setFault(id, type, 60);
    const out = [];
    let warm = -99; let used = v.usedKwh;
    sim.advanceTo(at + 50 * 60_000, (r) => { if (r.vehicle_id === id) out.push(r); warm = Math.max(warm, v.cargoC ?? -99); });
    used = v.usedKwh - used;
    return { sim, v, out, warm, used, km: v.odometerKm - km, alerts: out.flatMap((r) => alertsFor(v.info(), r, Date.parse(r.time), 60)) };
  };
  const van = run('west-reefer-003');
  assert.deepEqual(van.alerts, []);
  assert.ok(run('west-reefer-003', 'fridge_failure').warm > van.warm + 1);
  assert.ok(run('west-reefer-003', 'door_open').alerts.includes('Fridge warming'));
  assert.ok(run('west-reefer-003', 'battery_drain').used > van.used + 2);
  const bike = run('west-bike-001');
  assert.ok(bike.km > 3);
  const flat = run('west-bike-001', 'flat_tyre');
  assert.equal(flat.km, 0);
  assert.ok(flat.alerts.includes('Broken down'));
  assert.ok(run('west-bike-001', 'battery_overheat').alerts.includes('Battery too hot'));
  assert.equal(run('west-bike-001', 'signal_lost').out.length, 0);
  assert.throws(() => bike.sim.setFault('west-bike-001', 'fridge_failure'), RangeError);
  assert.throws(() => bike.sim.setFault('nope', 'flat_tyre'), RangeError);
});

test('a new city needs only data, and mistakes in it are explained', () => {
  const place = (name, lat, lon) => ({ name, lat, lon });
  const testville = {
    name: 'Testville', timeZone: 'Asia/Dubai', monthlyTempsC: Array(12).fill([10, 20]),
    traffic: { rushKmh: 30, normalKmh: 40, rushHours: [[7, 9]] },
    zones: { all: { depot: place('Depot', 25, 55), stores: [place('Store', 25.02, 55.02)], areas: [place('A', 25.15, 55), place('B', 25, 55.15), place('C', 24.85, 55), place('D', 25, 54.85)] } },
  };
  const fleets = ['ebike', 'reefer'].map((type) => ({ id: `tst-${type}`, name: type, type, city: 'testville', zone: 'all', count: 3 }));
  const sim = new Simulator({ cities: { ...CITIES, testville }, fleets: [...FLEETS, ...fleets], startMs: START });
  const before = new Map(sim.vehicles.map((v) => [v.id, v.odometerKm]));
  const faulty = new Set();
  sim.advanceTo(START + 3 * DAY, (r) => { // its areas are far apart, so drivers must turn back in time
    if (sim.find(r.vehicle_id).faults.size) faulty.add(r.vehicle_id);
    if (r.vehicle_id.startsWith('tst') && !faulty.has(r.vehicle_id)) assert.notEqual(r.status, 'stranded', `${r.vehicle_id} ${r.time}`);
  });
  const added = sim.vehicles.filter((v) => v.fleet.city === 'testville');
  assert.equal(added.length, 6);
  for (const v of added) {
    assert.ok(v.odometerKm - before.get(v.id) > 20, `${v.id} did not work`);
    assert.ok(Math.abs(v.lat - 25) < 0.2 && Math.abs(v.lon - 55) < 0.2, `${v.id} left its city`);
    assert.equal(v.info().time_zone, 'Asia/Dubai');
  }
  const swapped = structuredClone(testville);
  swapped.zones.all.stores = [place('Store', 55, 25)];
  assert.throws(() => new Simulator({ cities: { testville: swapped }, fleets }), /check lat and lon of "Store"/);
  assert.throws(() => new Simulator({ cities: { testville: { ...testville, timeZone: 'Moon' } }, fleets }), /timeZone/);
  assert.throws(() => new Simulator({ fleets }), /there is no city "testville"/);
});

test('a demo can start at a chosen hour, with real times in the readings', () => {
  const night = Date.parse('2026-12-26T21:30:00Z'); // 03:00 in Mumbai
  const busyAt = (hour) => {
    const sim = new Simulator({ startMs: Simulator.warmStart(night) });
    if (hour !== null) sim.setLocalHour(hour, night);
    sim.advanceTo(night);
    const last = [];
    sim.advanceTo(night + 60_000, (r) => last.push(r));
    assert.ok(last.every((r) => Date.parse(r.time) === night + 60_000));
    return last.filter((r) => !['parked', 'charging'].includes(r.status)).length;
  };
  assert.equal(busyAt(null), 0);
  assert.ok(busyAt(10) >= 10);
  assert.throws(() => new Simulator().setLocalHour(24, night), /start hour/);
});
