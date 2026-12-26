// Runs the fleet in real time and serves it over HTTP, a live event stream and (optionally) MQTT.
//   node server.js --scale 1 --interval 60 --port 4000 --speed 1 --mqtt mqtt://localhost:1883
// Choose the cities and fleets in public/sim/data/.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { Simulator } from './public/sim/index.js';

const FILES = { '/': ['index.html', 'text/html'] };
for (const f of ['index', 'core', 'cities', 'fleets', 'types/ebike', 'types/reefer']) FILES[`/sim/${f}.js`] = [`sim/${f}.js`, 'text/javascript'];
for (const f of ['cities', 'fleets']) FILES[`/sim/data/${f}.json`] = [`sim/data/${f}.json`, 'application/json'];

export async function startServer({ scale = 1, intervalS = 60, port = 4000, seed = 42, speed = 1, host = '127.0.0.1', mqttUrl = null, startHour = null } = {}) {
  const t0 = Date.now();
  const simNow = () => t0 + (Date.now() - t0) * speed;
  const sim = new Simulator({ scale, seed, intervalS, startMs: Simulator.warmStart(t0) });
  if (startHour !== null) sim.setLocalHour(startHour, t0);
  const keep = sim.vehicles.length <= 100 ? 1440 : 120; // readings kept in memory per vehicle
  const history = new Map(sim.vehicles.map((v) => [v.id, []]));
  const clients = new Set();
  let live = false;
  let mqttClient = null;

  if (mqttUrl) {
    const { default: mqtt } = await import('mqtt');
    mqttClient = mqtt.connect(mqttUrl);
    mqttClient.on('error', (e) => console.error('MQTT:', e.message));
  }

  const onReading = (r) => {
    const list = history.get(r.vehicle_id);
    list.push(r);
    if (list.length > keep) list.shift();
    if (!live) return; // the warm-up is history, not live traffic
    for (const res of clients) res.write(`data: ${JSON.stringify(r)}\n\n`);
    if (mqttClient?.connected) mqttClient.publish(`fleet/${r.fleet_id}/${r.vehicle_id}/telemetry`, JSON.stringify(r), { qos: 1 });
  };
  sim.advanceTo(t0, onReading); // replay yesterday and today so vehicles are mid-shift right away
  live = true;
  const timer = setInterval(() => sim.advanceTo(simNow(), onReading), 500);

  const config = () => ({ interval_s: sim.intervalS, now: simNow(), speed, vehicles: sim.info() });
  const latest = (id) => history.get(id).at(-1) ?? null;

  async function route(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const json = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const body = async () => {
      let text = '';
      for await (const chunk of req) { text += chunk; if (text.length > 10_000) throw new RangeError('body too large'); }
      try { return JSON.parse(text || '{}') ?? {}; } catch { throw new RangeError('body must be JSON'); }
    };
    const key = `${req.method} ${url.pathname}`;

    if (req.method === 'GET' && FILES[url.pathname]) {
      const [name, type] = FILES[url.pathname];
      const data = await readFile(new URL(`./public/${name}`, import.meta.url));
      res.writeHead(200, { 'content-type': `${type}; charset=utf-8` });
      return res.end(data);
    }
    if (key === 'GET /api/config') return json(200, config());
    if (key === 'GET /api/vehicles') return json(200, sim.info().map((i) => ({ ...i, latest: latest(i.vehicle_id) })));
    if (key === 'GET /api/stream') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      res.write(': connected\n\n');
      clients.add(res);
      return req.on('close', () => clients.delete(res));
    }
    if (key === 'PUT /api/interval') {
      sim.setInterval((await body()).seconds);
      return json(200, config());
    }
    const m = url.pathname.match(/^\/api\/vehicles\/([\w-]+)\/(history|faults)$/);
    if (m && sim.byId.has(m[1])) {
      const [, id, what] = m;
      if (what === 'history' && req.method === 'GET') return json(200, history.get(id));
      if (what === 'faults' && req.method === 'POST') {
        const { type, minutes } = await body();
        sim.setFault(id, type, minutes);
        return json(200, { ok: true });
      }
      if (what === 'faults' && req.method === 'DELETE') { sim.clearFaults(id); return json(200, { ok: true }); }
    }
    return json(404, { error: 'not found' });
  }

  const server = http.createServer((req, res) => route(req, res).catch((e) => {
    const code = e instanceof RangeError ? 400 : 500;
    if (code === 500) console.error(e);
    if (!res.headersSent) res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: code === 400 ? e.message : 'server error' }));
  }));
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(port, host, ok); });
  return {
    sim, port: server.address().port, warmupMs: Date.now() - t0,
    async close() {
      clearInterval(timer);
      for (const c of clients) c.end();
      await mqttClient?.endAsync(true);
      server.closeAllConnections();
      await new Promise((ok) => server.close(ok));
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: a } = parseArgs({ options: {
    scale: { type: 'string', default: '1' }, interval: { type: 'string', default: '60' }, port: { type: 'string', default: '4000' },
    seed: { type: 'string', default: '42' }, speed: { type: 'string', default: '1' }, mqtt: { type: 'string' },
    'start-hour': { type: 'string' }, // for demos: pretend it is this hour in the city now
    host: { type: 'string', default: '127.0.0.1' }, // Docker needs 0.0.0.0; there is no login, so never publish it
  } });
  const stop = (e) => { console.error(e instanceof RangeError ? e.message : e); process.exit(1); };
  const s = await startServer({ scale: +a.scale, intervalS: +a.interval, port: +a.port, seed: +a.seed, speed: +a.speed, host: a.host, mqttUrl: a.mqtt, startHour: a['start-hour'] ? +a['start-hour'] : null }).catch(stop);
  console.log(`${s.sim.vehicles.length} vehicles running, a reading every ${a.interval} s. Open http://localhost:${s.port}`);
}
