"use client";

import { useMemo, useState } from "react";
import type { City, Me, Vehicle, VehicleType } from "@/lib/api";
import { signOut } from "@/lib/login";
import { STATUS_ORDER, STATUSES, type Status } from "@/lib/status";
import { useNow } from "@/lib/use-now";
import { useVehicles } from "@/lib/use-vehicles";
import { AddCity } from "./add-city";
import { FleetMap } from "./fleet-map";
import { VehicleForm } from "./vehicle-form";
import { VehicleList, type Row } from "./vehicle-list";

type Props = { me: Me; firstCities: City[]; types: VehicleType[]; mapsKey: string };

const byName = new Intl.Collator("en", { numeric: true }); // "E-bike 2" comes before "E-bike 10"

export function Dashboard({ me, firstCities, types, mapsKey }: Props) {
  const [cities, setCities] = useState(firstCities);
  const [cityId, setCityId] = useState(firstCities[0]?.id);
  const [filter, setFilter] = useState<Status>();
  const [selectedId, setSelectedId] = useState<string>();
  const [open, setOpen] = useState<"city" | "vehicle" | Vehicle>();
  const { vehicles, problem, paused, noSignalAfterMs, clockOffsetMs, changed } = useVehicles();
  const now = useNow() + clockOffsetMs;
  const city = cities.find((c) => c.id === cityId);

  const inCity = useMemo(
    () =>
      Object.values(vehicles ?? {})
        .filter((vehicle) => vehicle.city_id === cityId)
        .sort((a, b) => byName.compare(a.name, b.name)),
    [vehicles, cityId],
  );
  // The list and the map get the same rows, so they always show the same vehicles (T4).
  const rows: Row[] = inCity
    .filter((vehicle) => !filter || vehicle.status === filter)
    .map((vehicle) => {
      const ageMs = vehicle.live ? now - Date.parse(vehicle.live.time) : null;
      return { vehicle, ageMs, noSignal: ageMs === null || ageMs > noSignalAfterMs };
    });

  return (
    <div className="flex h-screen flex-col">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-200 bg-white px-4 py-2.5">
        <span className="text-lg font-semibold">{me.company.name}</span>
        {cities.length > 1 ? (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            City
            <select
              className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-900"
              value={cityId}
              onChange={(event) => {
                setCityId(event.target.value);
                setSelectedId(undefined);
              }}
            >
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="text-sm">{city?.name}</span>
        )}
        {city && <span className="text-sm text-slate-600">{localTime(now, city.time_zone)}</span>}
        <button className="button-quiet" onClick={() => setOpen("city")}>
          Add city
        </button>
        <div className="ml-auto flex items-center gap-3 text-sm">
          <span className="text-slate-600">{me.name}, dispatcher</span>
          <button className="button-quiet" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      {city ? (
        <main className="grid min-h-0 flex-1 grid-cols-[26rem_1fr]">
          <section aria-label="Vehicles" className="flex min-h-0 flex-col border-r border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3">
              <div className="flex items-center justify-between">
                <h1 className="text-lg font-semibold">Vehicles</h1>
                <button className="button-main" onClick={() => setOpen("vehicle")}>
                  Add vehicle
                </button>
              </div>
              <div role="group" aria-label="Filter by status" className="mt-3 flex flex-wrap gap-1.5">
                <Chip label="All" count={inCity.length} on={!filter} onClick={() => setFilter(undefined)} />
                {STATUS_ORDER.map((status) => (
                  <Chip
                    key={status}
                    label={STATUSES[status].label}
                    colour={STATUSES[status].colour}
                    count={inCity.filter((vehicle) => vehicle.status === status).length}
                    on={filter === status}
                    onClick={() => setFilter(filter === status ? undefined : status)}
                  />
                ))}
              </div>
            </div>
            {vehicles && (paused || problem) && (
              <p role="status" className="bg-amber-50 px-4 py-2 text-sm text-amber-900">
                Live updates are paused. Connecting again…
              </p>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {!vehicles && (
                <p role={problem ? "alert" : "status"} className="p-4 text-sm text-slate-600">
                  {problem ? `${problem} Trying again…` : "Loading vehicles…"}
                </p>
              )}
              {vehicles && rows.length === 0 && (
                <p className="p-4 text-sm text-slate-600">
                  {filter
                    ? `No vehicle is "${STATUSES[filter].label}" right now.`
                    : `No vehicles in ${city.name} yet. Add the first one.`}
                </p>
              )}
              <VehicleList rows={rows} selectedId={selectedId} onSelect={setSelectedId} onEdit={setOpen} />
            </div>
          </section>
          <section aria-label="Map" className="min-h-0">
            <FleetMap mapsKey={mapsKey} city={city} rows={rows} selectedId={selectedId} onSelect={setSelectedId} />
          </section>
        </main>
      ) : (
        <main className="p-6 text-slate-600">Add the first city your company delivers in.</main>
      )}

      {open === "city" && (
        <AddCity
          // Most companies stay in one country, so start with the time zone of the current city.
          timeZone={city?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}
          onAdded={(newCity) => {
            setCities([...cities, newCity]);
            setCityId(newCity.id);
            setSelectedId(undefined);
            setOpen(undefined);
          }}
          onClose={() => setOpen(undefined)}
        />
      )}
      {open && open !== "city" && cityId && (
        <VehicleForm
          vehicle={open === "vehicle" ? undefined : open}
          cityId={cityId}
          cities={cities}
          types={types}
          onSaved={(vehicle) => {
            changed([vehicle]);
            setOpen(undefined);
          }}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  );
}

function Chip(props: { label: string; count: number; colour?: string; on: boolean; onClick: () => void }) {
  return (
    <button
      aria-pressed={props.on}
      onClick={props.onClick}
      className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
        props.on ? "border-teal-700 bg-teal-50 font-medium" : "border-slate-300 bg-white hover:bg-slate-50"
      }`}
    >
      {props.colour && (
        <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: props.colour }} />
      )}
      {props.label}
      <span className="tabular-nums text-slate-500">{props.count}</span>
    </button>
  );
}

/** The clock of the city, not of this computer (C8). */
function localTime(now: number, timeZone: string): string {
  const time = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit" });
  return `${time.format(now)} local time`;
}
