import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server.js';
import { FLEETS } from '../public/sim/fleets.js';

test('server: live stream, interval change, faults and MQTT', async () => {
  const { default: aedesFactory } = await import('aedes');
  const net = await import('node:net');
  const aedes = aedesFactory();
  const broker = net.createServer(aedes.handle);
  await new Promise((ok) => broker.listen(0, '127.0.0.1', ok));
  const viaMqtt = [];
  aedes.on('publish', (p) => { if (p.topic.startsWith('fleet/')) viaMqtt.push([p.topic, JSON.parse(p.payload)]); });

  // speed 60: one simulated minute per real second, so the test is quick
  const s = await startServer({ port: 0, speed: 60, mqttUrl: `mqtt://127.0.0.1:${broker.address().port}` });
  const base = `http://127.0.0.1:${s.port}`;
  try {
    const all = await (await fetch(`${base}/api/vehicles`)).json();
    assert.equal(all.length, FLEETS.reduce((n, f) => n + f.count, 0));
    assert.ok(all.every((v) => v.latest));
    assert.equal((await (await fetch(`${base}/api/vehicles/west-reefer-001/history`)).json()).length > 1000, true);

    const stream = await fetch(`${base}/api/stream`);
    let text = '';
    const until = Date.now() + 3500;
    for await (const chunk of stream.body) { text += Buffer.from(chunk); if (Date.now() > until || (text.split('data:').length > 60 && viaMqtt.length)) break; }
    assert.ok(text.split('data:').length > 4, 'expected live readings');
    assert.ok(viaMqtt.length > 0, 'expected MQTT readings');
    assert.match(viaMqtt[0][0], /^fleet\/\w+-\w+\/[\w-]+-\d+\/telemetry$/);
    assert.equal(typeof viaMqtt[0][1].battery_pct, 'number');

    const put = (seconds) => fetch(`${base}/api/interval`, { method: 'PUT', body: JSON.stringify({ seconds }) });
    assert.equal((await (await put(300)).json()).interval_s, 300);
    assert.equal((await put(7)).status, 400);
    const fault = (b) => fetch(`${base}/api/vehicles/west-reefer-001/faults`, { method: 'POST', body: b });
    assert.equal((await fault('{"type":"door_open"}')).status, 200);
    assert.equal((await fault('{"type":"x"}')).status, 400);
    assert.equal((await fault('nonsense')).status, 400);
    assert.equal((await fetch(`${base}/sim/types/reefer.js`)).status, 200);
    assert.equal((await (await fetch(`${base}/sim/data/cities.json`)).json()).mumbai.name, 'Mumbai');
    assert.equal((await fetch(`${base}/package.json`)).status, 404);
  } finally {
    await s.close();
    await new Promise((ok) => aedes.close(ok));
    broker.close();
  }
});
