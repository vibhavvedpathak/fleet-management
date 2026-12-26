# Fleet simulator

Simulates delivery fleets in real time, so the app can be built and tested without vehicles. Each vehicle sends a reading every minute by default.

| Fleet | Vehicles | Work |
|---|---|---|
| `west-bike` | 8 low-speed e-bikes, Mumbai's western suburbs | Quick commerce from neighbourhood stores |
| `east-bike` | 8 low-speed e-bikes, Mumbai's eastern suburbs | Quick commerce from neighbourhood stores |
| `west-reefer` | 6 refrigerated EVs, Mumbai's western suburbs | Rounds with frozen food, dairy, fish and meat |
| `east-reefer` | 4 refrigerated EVs, Mumbai's eastern suburbs | Rounds with frozen food, dairy, fish and meat |

"Reefer" means a refrigerated vehicle. Frozen food travels in electric mini-trucks, and dairy, fish and meat in electric cargo three-wheelers.

The fleets are generic. They contain no data from those companies.

## Run it

Needs Node.js 20.10 or newer.

```bash
npm install
npm start
```

Open http://localhost:4000.

| Option | Default | Meaning |
|---|---|---|
| `--scale 100` | 1 | Multiply every fleet's size (100 = 2,600 vehicles) |
| `--interval 300` | 60 | Seconds between readings (300 = 5 minutes, multiples of 10) |
| `--speed 60` | 1 | 1 is real time; 60 plays an hour in a minute |
| `--port 4000` | 4000 | Web address port |
| `--start-hour 10` | off | For demos at night: vehicles behave as if it were 10:00 in their city now. The times they report stay real |
| `--host 0.0.0.0` | 127.0.0.1 | Who may connect. Only for Docker: the server has no login |
| `--mqtt mqtt://localhost:1883` | off | Also publish to MQTT, on `fleet/<fleet id>/<vehicle id>/telemetry` |

Example: `node server.js --scale 10 --interval 300`

## Use it from your app

| Request | Result |
|---|---|
| `GET /api/vehicles` | Every vehicle with its latest reading |
| `GET /api/vehicles/west-bike-001/history` | Recent readings |
| `GET /api/stream` | Live readings (server-sent events) |
| `PUT /api/interval` with `{"seconds": 300}` | Change how often vehicles report |
| `POST /api/vehicles/west-bike-001/faults` with `{"type": "flat_tyre", "minutes": 45}` | Break something |
| `DELETE /api/vehicles/west-bike-001/faults` | Fix that vehicle |

Every reading has the same main fields (`vehicle_id`, `fleet_id`, `type`, `time`, `status`, `lat`, `lon`, `speed_kmh`, `battery_pct` and so on). What differs by type is under `sensors`: battery ID, battery temperature and order for e-bikes; fridge, cargo temperature and door for refrigerated EVs.

- E-bike faults: `battery_overheat`, `battery_drain`, `flat_tyre`, `signal_lost`
- Refrigerated EV faults: `fridge_failure`, `door_open`, `battery_drain`, `charger_fault`, `signal_lost`

About 1 vehicle in 7 also gets a random fault each day. The server listens on this computer only and has no login; sort out both before putting it online.

## Add a city or change the fleets

This needs no code, only two data files. Restart the simulator afterwards.

1. In `public/sim/data/cities.json`, copy the `mumbai` entry, give it a new id such as `pune`, and change its facts:

| Field | Meaning |
|---|---|
| `timeZone` | A name such as `Asia/Kolkata` |
| `monthlyTempsC` | 12 pairs of average [min, max] in °C, January first |
| `traffic` | Average speeds including stops, and the rush hours. TomTom's traffic index lists many cities |
| `zones` | One or more parts of the city. Each has a `depot` for refrigerated EVs, at least one of the `stores` for e-bikes, and at least three `areas` for deliveries |

2. In `public/sim/data/fleets.json`, add its fleets. `type` is `ebike` or `reefer`, and `city` and `zone` are the ids from step 1.

If something is missing or mistyped, the simulator doesn't start and says what to correct. Everything must be within 25 km of the zone's depot, so split a very large city into zones. Keep stores more than 2 km from the coast or a big lake, because e-bike customers are up to 2 km away in any direction.

Only a new **vehicle type**, such as taxis, needs code: write a file in `public/sim/types/` that extends `Vehicle`, then add it to `TYPES` in `public/sim/index.js`, to `FILES` in `server.js` and to `files` in `scripts/build-page.js`.

## Where the numbers come from

**Published**
- Indian delivery e-bikes: 25 km/h, about 50 km per battery, and about three swaps in a 10-12 hour shift ([ThePrint](https://theprint.in/ground-reports/rental-e-scooters-were-meant-for-office-goers-gig-workers-now-bring-up-to-90-of-business/3070852/)); 3-4 minutes per swap ([Outlook Business](https://www.outlookbusiness.com/start-up/news/unit-economics-new-markets-green-miles-how-ev-fleet-operators-are-riding-the-quick-commerce-wave)); 15 kg carrier ([RushLane](https://www.rushlane.com/made-by-bajaj-yulu-dex-gr-evs-marks-entry-into-bengaluru-12474056.html))
- Electric mini-truck, based on the Tata Ace EV 1000: 21.3 kWh battery, 1,000 kg payload, 60 km/h, 105-minute fast charge ([Tractor Junction](https://trucks.tractorjunction.com/en/news/tata-ace-ev-vs-tata-ace-pro-ev-price-range-features-comparison), [TrucksDekho](https://trucks.cardekho.com/en/news/detail/tata-motors-electric-small-commercial-vehicles-explained-ace-ev-ace-ev1000-ace-pro-ev-for-sustainable-last-mile-delivery-3406.html))
- Electric three-wheeler, based on the Euler HiLoad EV: 13 kWh battery, 688 kg payload, 100-120 km real range ([Tractor Junction](https://trucks.tractorjunction.com/en/news/euler-motors-revealed-hiload-ev-with-enhanced-range)). Sources disagree on some of its figures.
- Mumbai traffic in 2025: 20.8 km/h on average, 17.6 km/h at rush hour ([TomTom](https://www.tomtom.com/traffic-index/city/mumbai/))
- Cooling power, scaled down for a smaller box ([Thermo King](https://europe.thermoking.com/wp-content/uploads/2021/02/TK80014_E200_Brochure_02-2021-EN_V3.0_LR-1.pdf))
- Coordinates: OpenStreetMap, rounded to about 100 m

**Estimated:** the e-bike's battery size in kWh, everything about the cooled box (size, weight, insulation, and so the payload that is left), three-wheeler charging power, trip distances, order rates and weights, shifts, which suburbs have a store or depot, and monthly temperatures.

## Known limits

- Vehicles move in straight lines, with distances lengthened by 35%. They do not follow real roads yet.
- Nothing has been compared with data from a real vehicle.
- A prediction model trained only on this data will mostly learn the rules written here.

Tests: `npm test`. Single-file page: `npm run page`.
