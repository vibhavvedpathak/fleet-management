Build the first working version (MVP) of this project.

Read these fully before anything else:
- @instructions.md has my requirements. Codes such as D2 and K4 below refer to it.
- @technical-notes.md has the tech stack and the rules that must always hold.
- `fleet-simulator/` is my existing vehicle simulator. Read its README and code.

I am the owner. The list below is the scope I have chosen, so build only this. If something else seems necessary, ask me first.

# Goal

A dispatcher at a small delivery company signs in, sees their vehicles live on a map, creates an order, picks one of three suggested riders, and follows the delivery until the vehicle is parked in its compound again. Everything runs on my Windows computer with Docker Desktop.

# In this version

1. **Companies and login (P5, C1).** Two demo companies with made-up names. Two roles: dispatcher and rider. Each company sees only its own data.
2. **Vehicles (C2, C4, C5, C6).** Vehicles come from the simulator. A dispatcher can also add and edit vehicles and riders with a form. A vehicle with no tracker shows "no signal".
   **Cities (C8).** Each demo company starts with one city, Mumbai. A dispatcher can add another with a short form: name, time zone, map centre and usual traffic speeds. A city picker appears once a company has more than one.
3. **Two tabs (T1 to T4, T6).** Vehicles and Riders, with the status filters from the table in instructions.md, live counts, and a map that follows the filter.
4. **Riders (D1, basic D9).** Name, phone, shift, allowed vehicle types, licence expiry date.
5. **Attaching (D2, D3).** The dispatcher attaches a rider to a vehicle. They stay attached until the vehicle is parked in its compound.
6. **Orders (O1).** A "Create order" button with pickup, drop-off, goods type, weight, required temperature and deadline.
7. **Suitability (C3).** Yes, risky or no for each vehicle, always with the reason.
8. **Suggestions (D4 to D7).** The best three riders with reasons. The dispatcher always chooses. Idle and returning riders count too. Use fixed rules, not an AI model.
9. **Compounds (K1 to K5).** The dispatcher draws a compound on the map. The rider confirms parking, and the app refuses it outside the perimeter.
10. **Rider web page (part of D10).** It works on a phone screen: see my order, update its status, confirm parking, report a problem.
11. **Warnings (W1).** Late order, low battery, no signal and warm cargo, each with a suggested next step.

# Not in this version

CSV upload, search and extra filters (T5), customer tracking link, online shop connection, company logos and colours, QR codes, the native mobile app, moving orders after a breakdown, reports, chat assistant, machine learning, AWS and Terraform. Don't build these or add empty screens for them. Don't make choices that block them later.

# Choices for this version

- **Services:** run PostgreSQL with PostGIS, Redis, Mosquitto, Keycloak, `api`, `worker`, `web` and the simulator with Docker Compose. One command starts everything.
- **Login:** import a Keycloak setup file with the demo companies and users, so I never have to configure it by hand. Demo passwords are for local use only.
- **Map:** Google Maps, with the key in `.env`. If the key is missing, everything except the map must still work, and the map area must explain how to add it.
- **Travel time:** estimate it from straight-line distance and vehicle speed for now, in one module that can use the Google Routes API later. Make no paid requests.
- **Demo data:** connect the simulator's Mumbai West fleets (`west-…`) to one company and its Mumbai East fleets (`east-…`) to the other. Create riders, compounds and a few orders for both. Place the compounds at the stores and depots in the simulator's `public/sim/data/cities.json`. Load the demo cities from that file too, so they are written down only once.

# The simulator needs a new mode

Today it invents its own orders and ignores ours. Move it to `apps/simulator` and add a dispatch mode. Keep the current behaviour as the default, and keep its existing tests passing.

In dispatch mode:
- Vehicles wait in their compound and invent no orders.
- Our `worker` sends commands over MQTT on `fleet/<fleet id>/<vehicle id>/command`: go to pickup and deliver, return to compound, cancel.
- The vehicle drives there, and its readings include our order ID.
- A repeated command must not start the delivery twice.
- Battery, fridge, charging and faults keep working as they do now.
- Add a `--host` option for Docker, but publish its port only on 127.0.0.1.

Run it in real time (`--speed 1`), because a higher speed puts future times in the readings. Use a reading every 10 seconds for demos and every 60 seconds normally.

# How to work

1. **Plan first.** Show me a short plan with the folder structure, the database tables, the vehicle and rider statuses with what causes each change, and any questions. Then wait for my OK.
2. **Build in small steps, in this order:**
   1. Docker setup, login and company separation
   2. Simulator data arriving, with the vehicle list and map live
   3. Riders, attaching and compounds
   4. Orders, suitability, suggestions and the simulator's dispatch mode
   5. Rider web page and parking
   6. Warnings, demo data and polish
3. **After each step,** start the app, check that the step really works, run the tests, update `PROGRESS.md`, and commit locally. Then tell me in a few simple sentences what works, how I can try it, and what does not work yet. Continue without waiting, unless you need a decision from me.
4. **Teach me as you go.** I am learning Python, FastAPI and PostgreSQL. Keep the code simple and readable. After each step, explain the two or three most important files. For each main tool, write the short note that technical-notes.md asks for, so I can explain in an interview why we chose it.
5. **Be honest.** Never say something works if you have not run it. If you use a shortcut or fake data, say so.
6. **Ask me before** anything that costs money, deletes data, goes online, or adds a tool that is not in technical-notes.md.

# Keep a shared log for other developers

Other developers will work on this with me. Create `PROGRESS.md` in the main folder in step 1, and keep it up to date the whole time, so a new developer can continue without asking me.

It has these sections, in this order:

1. **Current state:** what works, what is half done and what is broken right now. Rewrite this each time, so it is always true.
2. **Next tasks:** a list with the requirement code, a short description, and who is working on it (or "free"). A developer puts their name on a task before starting it.
3. **Decisions:** the date, what was decided and why. Link to the longer notes in `docs/decisions/`.
4. **Known problems:** what goes wrong, how to make it happen, and any workaround.
5. **Change log:** newest first. Each entry has the date, who did it (my name or the developer's, plus "with Claude Code"), the requirement codes, what changed, the main files, how it was tested and the result.

Rules for this file:
- Update it after every finished piece of work, in the same commit as the code. Also update it before you stop, even if the work is unfinished.
- Read it at the start of every session, before changing any code.
- Write only what really happened. If a test failed or was not run, say so.
- Keep entries short and simple. Never put passwords, keys or personal data in it.
- Get the latest version from Git before editing, and never delete another developer's entry.
- When the change log passes about 200 lines, move the oldest entries to `docs/progress-archive.md`.

Also create `CONTRIBUTING.md` with how to set up the project on a new computer, how to name branches, how to run the tests, and what to check before asking for a review.

# Design

Make it look like a calm, professional tool that a dispatcher uses all day. Put the map and the list side by side, use clear status colours that also have text, and keep the wording simple. Show what is happening when data is loading, empty, out of date or failed. The dashboard is for a computer screen. The rider page is for a phone.

# Finished when

An automated Playwright test does this whole journey, and I can do it by hand too:

1. The dispatcher signs in and sees only their own company's vehicles moving on the map.
2. They attach a rider to a parked vehicle.
3. They create a frozen order and see which vehicles are suitable, risky or not suitable, and why.
4. They choose one of the three suggested riders.
5. The rider opens their page on a phone-sized screen and sees the order.
6. The vehicle drives to the pickup and the drop-off, and both tabs change status live.
7. The rider becomes idle, and the dispatcher can give them another order.
8. Confirming parking outside the compound is refused. Inside it works, and the rider and vehicle are released.
9. A simulated fridge failure creates a warning with a suggested next step.
10. The dispatcher of the other company cannot see any of this, on screen or through the API.

Also write a README with the exact Windows steps to start, stop and reset the app, the demo logins, and how to get a Google Maps key and set a daily limit.

Start now: read the files, look at the simulator, and show me the plan.
