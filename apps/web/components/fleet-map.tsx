"use client";

// Everything about Google Maps is in this file. Without a key the rest of the dashboard still works.
import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  Map,
  useApiLoadingStatus,
  useMap,
} from "@vis.gl/react-google-maps";
import { Component, useEffect, type ReactNode } from "react";
import type { City } from "@/lib/api";
import { STATUSES } from "@/lib/status";
import type { Row } from "./vehicle-list";

type Props = { city: City; rows: Row[]; selectedId?: string; onSelect: (id: string) => void };

export function FleetMap({ mapsKey, ...props }: Props & { mapsKey: string }) {
  if (!mapsKey) {
    return (
      <MapNotice title="The map needs a Google Maps key">
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-left">
          <li>Get a free key. The README explains how.</li>
          <li>
            Write it in the file <code>.env</code> after <code>GOOGLE_MAPS_API_KEY=</code>
          </li>
          <li>
            Run <code>docker compose up --wait</code> and reload this page.
          </li>
        </ol>
        <p className="mt-3">Everything else works without the map.</p>
      </MapNotice>
    );
  }
  return (
    <APIProvider apiKey={mapsKey}>
      <MapFence>
        <LoadedMap {...props} />
      </MapFence>
    </APIProvider>
  );
}

/**
 * Catches errors inside the map, so that they never take the vehicle list down with it.
 * This is needed: when Google refuses a key, its own marker code throws an error.
 */
class MapFence extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    return this.state.broken ? <MapProblem /> : this.props.children;
  }
}

function MapProblem() {
  // Google does not tell us reliably which of these it was, so name all three.
  return (
    <MapNotice title="The map could not load">
      <ul className="mt-2 list-disc space-y-1 pl-5 text-left">
        <li>
          Is the key in <code>.env</code> complete and correct? After changing it, run{" "}
          <code>docker compose up --wait</code> and reload this page.
        </li>
        <li>Is the internet connection working?</li>
        <li>A free demo key stops after 100 map loads and works again the next day.</li>
      </ul>
    </MapNotice>
  );
}

function MapNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid h-full place-items-center bg-slate-100 p-6 text-sm text-slate-600">
      <div className="max-w-sm text-center">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function LoadedMap({ city, rows, selectedId, onSelect }: Props) {
  const status = useApiLoadingStatus();
  if (status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED) return <MapProblem />;
  return (
    <Map
      mapId="DEMO_MAP_ID" // Google's ID for testing; our own markers need some map ID
      defaultCenter={{ lat: city.lat, lng: city.lon }}
      defaultZoom={11}
      gestureHandling="greedy"
      streetViewControl={false}
      mapTypeControl={false}
      fullscreenControl={false}
      clickableIcons={false}
    >
      <Follow city={city} selected={rows.find((row) => row.vehicle.id === selectedId)} />
      {rows.map((row) => (
        <Marker key={row.vehicle.id} row={row} selected={row.vehicle.id === selectedId} onSelect={onSelect} />
      ))}
    </Map>
  );
}

/** Moves the map when another city or vehicle is chosen, but never while the user is just looking around. */
function Follow({ city, selected }: { city: City; selected?: Row }) {
  const map = useMap();
  useEffect(() => {
    map?.panTo({ lat: city.lat, lng: city.lon });
    map?.setZoom(11);
  }, [map, city.id, city.lat, city.lon]);

  const id = selected?.vehicle.id;
  const live = selected?.vehicle.live;
  useEffect(() => {
    if (live) map?.panTo({ lat: live.lat, lng: live.lon });
    // Only a new choice moves the map, not every new position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, id]);
  return null;
}

function Marker({ row, selected, onSelect }: { row: Row; selected: boolean; onSelect: (id: string) => void }) {
  const { vehicle, noSignal } = row;
  if (!vehicle.live) return null;
  const status = STATUSES[vehicle.status];
  return (
    <AdvancedMarker
      position={{ lat: vehicle.live.lat, lng: vehicle.live.lon }}
      title={`${vehicle.name}: ${status.label}${noSignal ? ", no signal" : ""}`}
      zIndex={selected ? 2 : 1}
      anchorTop="-50%"
      onClick={() => onSelect(vehicle.id)}
    >
      <div
        className={`rounded-full border-2 border-white shadow-md ${
          selected ? "px-2.5 py-1 text-xs font-medium text-white" : "size-5"
        }`}
        style={{ backgroundColor: status.colour, opacity: noSignal ? 0.5 : 1 }}
      >
        {selected && vehicle.name}
      </div>
    </AdvancedMarker>
  );
}
