"use client";

// All vehicles of the company, kept up to date over a WebSocket.
import { useCallback, useEffect, useState } from "react";
import { api, API_URL, errorText, type Vehicle } from "./api";
import { currentToken } from "./login";

type VehicleMap = Record<string, Vehicle>;

const LONGEST_PAUSE_MS = 15_000;

/** Adds changed vehicles, but never replaces a newer reading with an older one. */
function merge(old: VehicleMap, changed: Vehicle[]): VehicleMap {
  const next = { ...old };
  for (const vehicle of changed) {
    const known = next[vehicle.id]?.live;
    const sameTracker = next[vehicle.id]?.tracker_id === vehicle.tracker_id;
    if (known && vehicle.live && sameTracker && Date.parse(known.time) > Date.parse(vehicle.live.time)) continue;
    next[vehicle.id] = vehicle;
  }
  return next;
}

export function useVehicles() {
  const [vehicles, setVehicles] = useState<VehicleMap>();
  const [problem, setProblem] = useState("");
  const [paused, setPaused] = useState(false); // the live connection was lost
  const [noSignalAfterMs, setNoSignalAfterMs] = useState(180_000);
  const [clockOffsetMs, setClockOffsetMs] = useState(0); // server clock minus the clock of this computer

  const changed = useCallback((list: Vehicle[]) => setVehicles((old) => merge(old ?? {}, list)), []);

  useEffect(() => {
    let stopped = false;
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pauseMs = 1_000;

    async function loadList() {
      try {
        const { data, error } = await api.GET("/vehicles");
        if (stopped) return;
        if (!data) return setProblem(errorText(error));
        setClockOffsetMs(Date.parse(data.server_time) - Date.now());
        setNoSignalAfterMs(data.no_signal_after_s * 1000);
        changed(data.vehicles);
        setProblem("");
      } catch {
        if (!stopped) setProblem("The vehicles could not be loaded.");
      }
    }

    async function connect() {
      const token = await currentToken().catch(() => "");
      if (stopped) return;
      socket = new WebSocket(`${API_URL.replace(/^http/, "ws")}/live`);
      socket.onopen = () => socket?.send(JSON.stringify({ token }));
      socket.onmessage = (event: MessageEvent<string>) => {
        const message = JSON.parse(event.data) as { ready?: true; vehicles?: Vehicle[] };
        if (message.vehicles) changed(message.vehicles);
        if (message.ready) {
          setPaused(false);
          pauseMs = 1_000;
          void loadList(); // catches up on everything that happened while we were not connected
        }
      };
      socket.onclose = () => {
        if (stopped) return;
        setPaused(true);
        timer = setTimeout(() => void connect(), pauseMs);
        pauseMs = Math.min(pauseMs * 2, LONGEST_PAUSE_MS);
      };
    }

    void loadList();
    void connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [changed]);

  return { vehicles, problem, paused, noSignalAfterMs, clockOffsetMs, changed };
}
