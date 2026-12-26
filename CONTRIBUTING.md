# Working on this project

## Before you start

1. Read [PROGRESS.md](PROGRESS.md): what works, what is open, and who is doing what.
2. Put your name on a task there before you begin it.
3. Read [instructions.md](instructions.md) for the requirements and [technical-notes.md](technical-notes.md) for the rules.

## Set up a new computer (Windows)

Install Docker Desktop, Git and Node.js 24. Then, in PowerShell:

```powershell
winget install astral-sh.uv
npm install -g pnpm@12.31.0
```

Open a **new** terminal in the project folder, because the old one does not know `uv` yet:

```powershell
cd apps/backend; uv sync; cd ../..
cd apps/web; pnpm install; cd ../..
cd e2e; pnpm install; cd ..
cd apps/simulator; npm install; cd ../..
docker compose up --build --wait
```

`uv` downloads the right Python version by itself. If PowerShell refuses to run `pnpm`, use `pnpm.cmd` instead.

## Folders

| Folder | What |
|---|---|
| `apps/backend` | The API and the worker: one package per area, such as `app/vehicles`. Rules without web or database code are in `app/domain`, database changes in `migrations/versions` |
| `apps/web` | The dashboard (Next.js) |
| `apps/simulator` | Simulated vehicles. Cities and fleets are data files, see its README |
| `infra` | Setup files for Keycloak, PostgreSQL and Mosquitto |
| `e2e` | The browser test of the running app |
| `docs/decisions` | Why we chose each tool |

## Run the checks

| Folder | Commands |
|---|---|
| `apps/backend` | `uv run ruff format --check .`, `uv run ruff check .`, `uv run mypy`, `uv run pytest` |
| `apps/web` | `pnpm lint`, `pnpm typecheck` |
| `apps/simulator` | `npm test` |
| `e2e` | `pnpm typecheck`, `pnpm test` |

- The backend tests need the database and Redis: `docker compose up -d --wait db redis`. They use their own database, `fleet_test`, so your demo data is safe.
- The browser test needs the whole app running. It uses Microsoft Edge; set `BROWSER=chrome` for Chrome. A small stand-in replaces Google's map in the two map tests, so look at the real map yourself after changing `fleet-map.tsx`.
- Don't restart Docker services while a test runs.

**After changing an endpoint or its fields,** update the types of the web app:

```powershell
cd apps/backend; uv run python -m app.export_openapi
cd ../web; pnpm api-types
```

**After adding a table,** give it `tenant_id`, row-level security and grants, as in `0001_companies_and_cities.py`. A test fails if you forget the security.

## Branches

Use a short name with the requirement code: `feature/D2-attach-rider`, `fix/K4-parking-check`, `docs/readme`. Don't work directly on `main`.

## Before you ask for a review

- [ ] All checks above pass, or `PROGRESS.md` says which one fails and why.
- [ ] Every new endpoint has a test that company B cannot read or change company A's data.
- [ ] No passwords, keys, `.env` or personal data are in the commit.
- [ ] `PROGRESS.md` is updated in the same commit.
- [ ] A new tool has a short note in `docs/decisions/`, and the owner agreed to it.
