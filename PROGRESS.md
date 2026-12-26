# Progress

The shared log for everyone who works on this project. Read it before changing code, and update it in the same commit as your work.

## Current state

**Steps 1 and 2 of 6 are done: login, company separation, live vehicles.**

Works:
- `docker compose up --build --wait` starts everything: PostgreSQL, Redis, Mosquitto, Keycloak, API, worker, web app and simulator.
- Two demo companies with a dispatcher and a rider login each. PostgreSQL itself keeps them apart.
- A dispatcher sees the company's vehicles update live, filters them by status with live counts, and opens a vehicle for details such as battery and fridge temperature.
- The Google map shows the same vehicles as the list. They move by themselves, and clicking one opens it in the list.
- A dispatcher adds and changes vehicles, and adds cities. A vehicle that is silent for 3 minutes, or has no tracker, shows "No signal".
- The worker stores every reading, also after an outage of the database or a restart.

Half done:
- **Vehicle statuses come from the simulator's own words.** From step 3 on, riders, orders and compounds decide them. Until then "Parked" does not check a compound, and "Idle with rider" does not name a rider.
- Riders can sign in, but only see a message that the dashboard is for dispatchers.

Not built yet: Riders tab, compounds, orders, suggestions, rider page, warnings. A city cannot be edited or switched off on screen. Automatic checks on GitHub are not set up.

Broken: nothing known.

## Next tasks

| Code | Task | Who |
|---|---|---|
| D1, D2, D3, D9, C6, K1–K3, K5, T1, T3, T6 | Step 3: riders, attaching and compounds | free |
| O1, C3, D4–D7 | Step 4: orders, suitability, suggestions, simulator dispatch mode | free |
| D10, K4 | Step 5: rider web page and parking | free |
| W1 | Step 6: warnings, demo data and polish | free |
| – | Limit the number of requests per company (rule in `technical-notes.md`) | free |
| – | Delete old readings after a chosen time. At one reading every 10 seconds, the demo adds about 225,000 a day | free |

## Decisions

| Date | Decision | Why |
|---|---|---|
| 2026-12-26 | Demo is Mumbai only; vans became electric mini-trucks and three-wheelers | Realistic for quick delivery in India |
| 2026-12-26 | Cities are data, never code (C8) | A company can add one without a developer |
| 2026-12-26 | `tenants.id` is the organization ID from Keycloak | The company comes straight from the verified login |
| 2026-12-26 | No `users` table for now | The login token already carries name, role and company. Riders get a link to their login in step 3 |
| 2026-12-26 | Our PostgreSQL uses port 5433 on the computer | 5432 is often taken by another PostgreSQL |
| 2026-12-26 | TypeScript 5 and ESLint 10, as the Next.js 16.5 template picks them | Newest is not always supported by all related tools |
| 2026-12-26 | Celery waits until CSV upload | Nothing in this version needs it yet |
| 2026-12-26 | The newest vehicle state is only in PostgreSQL; Redis just passes live messages on | One truth. `technical-notes.md` suggested Redis for it, see the note on live updates |
| 2026-12-26 | The worker has its own database role, which can look up the company of a tracker | A message names only its tracker, and the API's role must not see other companies |
| 2026-12-26 | "No signal" after 180 seconds | Three missed readings at the normal 60 seconds |
| 2026-12-26 | Demo setting `DEMO_START_HOUR` | At night in Mumbai every vehicle is parked, so there is nothing to see |
| 2026-12-26 | Google's free Maps Demo Key for the demo | No billing account; 100 map loads a day |

Longer notes: [Python and FastAPI](docs/decisions/001-python-fastapi.md), [row-level security](docs/decisions/002-postgresql-row-level-security.md), [Keycloak](docs/decisions/003-keycloak-login.md), [Docker Compose](docs/decisions/004-docker-compose.md), [Next.js and generated types](docs/decisions/005-nextjs-and-generated-types.md), [Mosquitto and the worker](docs/decisions/006-mqtt-and-worker.md), [live updates](docs/decisions/007-live-updates.md).

## Known problems

- **Containers restart when the folder is written differently.** Starting from `c:\…` and later from `C:\…` makes Docker recreate some containers. Data stays, but everyone must sign in again. Workaround: ignore it, but don't do it while a test runs.
- **Keycloak forgets changes made in its admin page** when its container is recreated. Make lasting changes in `infra/keycloak/realm-fleet.json`.
- **pnpm warns "1 peer dependency has issues: eslint".** It comes from the official Next.js template. Lint works.
- **Mosquitto accepts any client inside the Docker network.** Its port is not published. Real trackers will need a login per device.

- **Vehicles at the same store cover each other on the map.** Use the list, or zoom in.
- **A company can enter any free tracker ID,** also one that belongs to somebody else's unregistered tracker. Before real trackers are used, a company must prove that a tracker is its own.
- **A database volume from before step 2 lacks the role `fleet_worker`,** because roles are created only once. Workaround: `docker compose down -v` (deletes the demo data) and start again.

## Change log

### 2026-12-26: Step 2, live vehicles, list and map (C2, C4, C5, C6, T1, T2, T4)

- **Who:** the owner, with Claude Code
- **Changed:** tables for vehicles, newest state and readings (one part per day), worker, live updates over WebSocket, dashboard with list, filters, map and vehicle form, demo vehicles from the simulator, simulator option `--start-hour`.
- **Main files:** `apps/backend/app/worker_main.py`, `apps/backend/app/vehicles/readings.py`, `apps/backend/app/live.py`, `apps/backend/app/domain/vehicle_types.py`, `apps/web/components/dashboard.tsx`, `apps/web/components/fleet-map.tsx`
- **Tested:** 67 backend, 8 simulator and 9 browser tests pass, and so do lint and type checks. By hand: 12 seconds without database and a worker restart lost no reading; a wrong map key leaves the list working.
- **Checked by hand with a real demo key:** 14 markers, movement, filter and clicking a marker. Changing the city on the real map was not checked.

### 2026-12-26: Step 1, login and company separation (P5, C1, C8)

- **Who:** the owner, with Claude Code
- **Changed:** Docker setup, Keycloak setup file, database roles, first migration, API (`/me`, `/cities`), dashboard with login and "Add city", browser test, README, CONTRIBUTING and decision notes. Moved `fleet-simulator` to `apps/simulator` and added `--host`.
- **Main files:** `docker-compose.yml`, `apps/backend/app/auth.py`, `apps/backend/app/db.py`, `apps/backend/migrations/versions/0001_companies_and_cities.py`, `apps/web/components/start.tsx`
- **Tested:** 31 backend, 7 simulator and 3 browser tests pass, and so do lint and type checks. Started from an empty database with the README commands. With row-level security removed in a temporary copy, 7 backend tests failed, as they should.

### 2026-12-26: Simulator for Mumbai, cities as data (C4, C5, C8)

- **Who:** the owner, with Claude Code
- **Changed:** Mumbai fleets with small refrigerated EVs, cities and fleets in data files, range planning so vehicles don't run flat.
- **Main files:** `apps/simulator/public/sim/data/`, `apps/simulator/public/sim/types/reefer.js`
- **Tested:** 7 of 7 simulator tests pass. A trial with Pune, added through the data files only, also passed.
