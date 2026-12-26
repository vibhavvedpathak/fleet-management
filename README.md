# Fleet platform

A fleet and delivery dashboard for small delivery companies. Many companies share the platform, and each one sees only its own data. The vehicles are simulated.

**What works today:** steps 1 and 2 of 6. Dispatchers sign in, see their own vehicles live in a list and on a map, filter them by status, and add vehicles and cities. See [PROGRESS.md](PROGRESS.md).

## Start (Windows)

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/). Start it and wait until it says it is running. Then open PowerShell in this folder.

**The first time only,** create your settings file and put your map key in it (see [The map key](#the-map-key)). The app also runs without a key, just without the map.

```powershell
Copy-Item .env.example .env
notepad .env
```

This makes a new file, `.env`. Write your key only there. `.env.example` goes to Git, where others can see it, and the app doesn't read it.

**Every time:**

```powershell
docker compose up --build --wait
```

The first start downloads a few gigabytes and takes several minutes. Then open **http://localhost:3000**.

| Demo login | Company | Role |
|---|---|---|
| `dispatcher@saffronkite.example` | Saffron Kite | Dispatcher |
| `rider@saffronkite.example` | Saffron Kite | Rider |
| `dispatcher@monsoonbasket.example` | Monsoon Basket | Dispatcher |
| `rider@monsoonbasket.example` | Monsoon Basket | Rider |

The password is always `demo1234`. These logins are for your own computer only.

To see two companies at once, open the second one in a private window. A normal second tab shares the login of the first.

## Stop and reset

```powershell
docker compose down        # stop, and keep the data
docker compose down -v     # stop and DELETE all data; the next start creates the demo again
```

## Useful addresses

| Address | What |
|---|---|
| http://localhost:3000 | Dashboard |
| http://localhost:8000/docs | All API endpoints, described automatically |
| http://localhost:4000 | The simulator's own page |
| http://localhost:8080 | Keycloak admin page: user `admin`, password `local-only-admin` |

All of them can be reached only from this computer.

## The map key

**Free, without a credit card:** Google's Maps Demo Key. It is meant for trying things out, not for a real product.

1. Open https://developers.google.com/maps/documentation/javascript/demo-key and sign in with a personal Google account. Company accounts are not accepted.
2. Choose **Get a Demo Key**, accept the terms and copy the key.
3. Write it in `.env` after `GOOGLE_MAPS_API_KEY=`, and run the start command again.

**Daily limit:** the demo key has one built in, 100 map loads a day. One load is one opening or reloading of the dashboard. After that the map pauses until the next day, and nothing is charged.

**Later, for a real product:** create a normal key in the Google Cloud console. That needs a billing account. In December 2026, 10,000 map loads a month were free. Before using such a key, allow only your own website and only the *Maps JavaScript API*, lower the limits under *Google Maps Platform > Quotas*, and set a budget alert.

Every visitor's browser can see a map key. That is normal, and the reason why the restrictions matter.

## Settings

Everything in `.env` is optional. After a change, run the start command again.

| Setting | Meaning |
|---|---|
| `GOOGLE_MAPS_API_KEY` | The map |
| `READING_SECONDS` | How often vehicles report: 10 for demos, 60 normally |
| `DEMO_START_HOUR` | Vehicles behave as if it were this hour in their city when the app starts. Leave it empty for the real time; at night in Mumbai almost everything is parked |

## If something goes wrong

- **"port is already allocated":** another program uses port 3000, 4000, 5433, 8000 or 8080. Stop that program.
- **All vehicles are parked:** it is probably night in Mumbai. Set `DEMO_START_HOUR=10` in `.env`.
- **A service does not start:** `docker compose ps -a` shows which one, and `docker compose logs api` shows why (replace `api` with its name).

## For developers

[CONTRIBUTING.md](CONTRIBUTING.md) explains the setup and tests, [technical-notes.md](technical-notes.md) the rules, and [docs/decisions/](docs/decisions/) why each tool was chosen.
