# Technical notes

Optional. Requirements are in `instructions.md`. This file is not loaded automatically.

On 26 December 2026 the owner asked for the best stack for the problem itself, and then for a backend that also helps them get a job. They chose Python for the backend, and want well-known tools only, so they can talk about them in interviews. Do not add niche tools without asking. The full version with a diagram is in the document "Fleet platform: tech stack and flow".

## Working rules

- Keep changes small. Run lint, type check and the affected tests before calling something done, and report failures honestly.
- Ask when a requirement is unclear or two of them conflict. Do not guess on choices that are expensive to reverse.
- **Ask before** creating paid cloud resources, deploying publicly, deleting data or adding a paid service.
- For each new tool, add a short note in `docs/decisions/` with the problem, the choice, the alternative and the cost. Explain it so a learner can follow.
- Check official docs for current versions. Do not rely on memory.
- The owner develops on Windows with Docker Desktop. Use `uv` for the backend and `package.json` scripts for the screens, and make sure both work on Windows. Run the Celery worker in Docker, because Celery does not officially support Windows.

The technology below was proposed by Claude. The owner may change it. Numbers such as D2 and O3 refer to `instructions.md`.

## Architecture

```text
Simulator (later real trackers through Traccar) -> Mosquitto -> worker -> PostgreSQL, Redis
Dashboard, rider app and page, customer link, company shop <-> api <-> PostgreSQL, Redis, Google Maps, AI model
```

| App | Responsibility |
|---|---|
| `web` | Dashboard, rider page, onboarding, customer tracking page (O3) |
| `mobile` | Rider app for Android and iPhone (D10) |
| `api` | Companies, users, riders, vehicles, orders, dispatch, reports, live updates |
| `worker` | Vehicle readings, compound checks, warnings, CSV imports, nightly work |

`api` and `worker` are one Python codebase started as separate programs: FastAPI for `api`, and an MQTT reader plus Celery for `worker`. Do not split it into microservices without a measured reason.

## Technology

| Area | Choice |
|---|---|
| Languages and repo | Python with type hints for the backend (uv, Ruff, mypy), strict TypeScript for `web` and `mobile` (pnpm), in one repository |
| Screens | Next.js, Tailwind CSS, Google Maps |
| Mobile app | React Native with Expo. Shares TypeScript types with `web`, and uses the same `api` |
| Backend | FastAPI, Pydantic, SQLAlchemy, Alembic for database changes. One package per area: companies, vehicles, riders, orders, dispatch |
| Contract | OpenAPI, from which the TypeScript client for `web` and `mobile` is generated |
| Login | Keycloak and its organizations feature. FastAPI verifies the token on every request |
| Database | PostgreSQL with PostGIS. Vehicle readings go in a table partitioned by day |
| Fast memory and jobs | Redis for the latest state, Celery for CSV imports and background jobs, a PostgreSQL outbox so no follow-up job gets lost |
| Live updates | WebSocket |
| Vehicle messages | Mosquitto (MQTT) |
| Travel time | Google Maps Routes API |
| Reports | Charts inside the dashboard, fed by totals that a nightly Celery job prepares |
| Chat assistant | AI model through its API, with read-only tools on our own API |
| Learning (G1) | LightGBM in the same Python codebase, later |
| Hosting | Docker on AWS Fargate, database on Amazon RDS for PostgreSQL, files on S3 |
| Setup, release, tests | Terraform, GitHub Actions, pytest, Playwright |
| Monitoring | Sentry, Grafana Cloud |

- Left out until there is a measured need: Kafka, Spark, Databricks, Kubernetes, microservices, Power BI.
- Use the newest version that all related tools support, then pin it.

## Rules that must always hold

**Tenant isolation**
- Every tenant-owned row has `tenant_id`. Enforce PostgreSQL row-level security in addition to application checks.
- Services connect with a database role that neither owns the tables nor bypasses row-level security. Set the tenant with `SET LOCAL` inside each transaction, so pooled connections cannot leak it.
- Take the tenant from the verified login or device identity, never from a request body.
- Include the tenant in every cache key, job, WebSocket channel and log line.
- Every new endpoint gets a test proving that tenant A cannot read or change tenant B's data.

**Reliable data**
- Save vehicle readings in batches, not one by one.
- Vehicle messages can arrive twice or late. A reading is unique by vehicle and time, and a late one must not overwrite a newer latest state.
- Background jobs are safe to run twice. Retry with growing pauses, then keep failed jobs where they can be seen.
- Save a change and its follow-up job in one transaction (outbox pattern), so no warning or shop update gets lost.
- Attaching a rider or assigning an order must be safe when two dispatchers click at once: use a transaction and a version check.

**Riders, vehicles and compounds**
- Store each attachment (D2, D3) as a `vehicle_assignment` with rider, vehicle, start and end time. Keep the history.
- A rider has at most one active vehicle, and a vehicle at most one active rider. Enforce this with partial unique indexes.
- Both tabs read the same stored state, so they can never disagree. Map the simulator's status names to ours in one place.
- Store each compound as a PostGIS polygon. The attachment ends only when the vehicle is stopped inside it with no open orders.
- GPS can jump by several metres. Allow a small tolerance and require several readings in a row before deciding that a vehicle is inside or outside.

**Cities (C8)**
- A city is a row, never code. Do not write a city's name, coordinates, time zone or speeds into the program.
- `cities` holds `id`, `tenant_id`, `name`, `time_zone`, `centre` (PostGIS point), `rush_kmh`, `normal_kmh`, `rush_hours` and `active`. The name is unique within a company. Two companies in the same city each have their own row.
- `vehicles`, `riders`, `compounds` and `orders` have a required `city_id`. Use a combined foreign key on (`tenant_id`, `city_id`), so a row can never point to another company's city.
- A rider can only attach to a vehicle in the same city, and suggestions only consider the order's city.
- Switch a city off with `active` instead of deleting it, so its history stays.

**Dispatch and AI**
- Google Maps charges per lookup above the free monthly amount. Use PostGIS to find the few nearest riders first, and ask Google only about those. Keep all map calls in one module so the provider can be changed, set a daily limit, and check Google's terms before storing its results.
- Keep suitability, range, temperature and ranking rules in a `domain` package as plain Python without FastAPI or database code, with unit tests. Fixed rules decide whether a delivery is safe, never a language model.
- Save each suggestion, the dispatcher's choice and the result, so suggestions can be measured and improved.
- Any AI feature uses the user's own permissions and tenant, treats order text as untrusted input, and has a usage limit.
- A model trained on simulator data mostly learns the simulator's rules. Never present its accuracy as real-world accuracy.

**General**
- Vehicle types plug in through one interface. Avoid checks for one named vehicle type across the codebase.
- Store times in UTC and show them in the time zone of the city they belong to (C8). Store money as integer minor units with a currency.

**Security and privacy**
- Validate all input. Apply rate limits per tenant. Verify webhook signatures.
- Keep secrets out of Git, images and logs. Commit only `.env.example`.
- Rider location is personal data under GDPR. Record it only during a shift, log who exports it, and apply retention and deletion to every copy.
- Tracking links (O3) use random tokens, expire after delivery and show only that delivery.
- Do not use real companies' names, logos or data in the product or demo.

## The fleet simulator

It lives in `apps/simulator`. Read its README first. It simulates 26 e-bikes and small refrigerated EVs (mini-trucks and three-wheelers) in Mumbai by default.

- It publishes to MQTT topic `fleet/<fleet id>/<vehicle id>/telemetry`. Run it with `--mqtt <broker URL>`.
- Shared fields include `vehicle_id`, `fleet_id`, `type`, `time`, `status`, `lat`, `lon`, `speed_kmh` and `battery_pct`. Type-specific fields are under `sensors`.
- `--scale 100` gives 2,600 vehicles, and `--interval 10` sends a reading every 10 seconds. The API can inject faults such as `fridge_failure` and `signal_lost`.
- Cities and fleets are data files in `public/sim/data/`. Adding a city there needs no code; its README explains how.

Known gaps, to fix when a requirement needs them:
- **Large fleets start slowly.** It replays more than a day of history first, and 2,600 vehicles at a 10-second interval were not ready after 90 seconds in our test. For large tests, add an option to skip the replay, and split vehicles across several simulator processes.
- Readings carry no tenant. `worker` must map each registered device to its tenant.
- The HTTP server has no login. It listens on `127.0.0.1` unless `--host` says otherwise (used for Docker), so never expose it publicly.
- **It invents its own orders and accepts no assignments.** Assigning orders (D5) needs a mode where our app sends a job and the vehicle carries it out.
- It has no riders and no compound boundaries. Demo mode must create both.
- Vehicles move in straight lines, not on roads.

## Definition of done

- Works in the UI, including loading, empty, error and stale-data states
- Tests cover the main path, a failure path and tenant isolation
- Has useful logs and metrics, and no secrets or personal data in logs
- README and decision notes are updated
- Lint, type checks, tests and build pass
