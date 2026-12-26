"use client";

// The "Add city" form (C8). The api checks everything again; this form only turns text into numbers.
import { useState, type FormEvent } from "react";
import { api, errorText, type City, type NewCity } from "@/lib/api";
import { Dialog, FormEnd } from "./dialog";

type Props = { timeZone: string; onAdded: (city: City) => void; onClose: () => void };

/** "18.52, 73.86" becomes [18.52, 73.86]. Anything else gives null. */
function readCentre(text: string): [number, number] | null {
  const match = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  return match ? [Number(match[1]), Number(match[2])] : null;
}

/** "8-11, 17-21" becomes [[8, 11], [17, 21]]. Empty text means no rush hours. */
function readRushHours(text: string): [number, number][] | null {
  if (!text.trim()) return [];
  const parts = text.split(",").map((part) => part.match(/^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/));
  if (parts.some((match) => !match)) return null;
  return parts.map((match) => [Number(match![1]), Number(match![2])]);
}

export function AddCity({ timeZone, onAdded, onClose }: Props) {
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    const centre = readCentre(text("centre"));
    const rushHours = readRushHours(text("rush_hours"));
    if (!centre) return setProblem("Write the map centre as two numbers, such as 18.5204, 73.8567.");
    if (!rushHours) return setProblem("Write the rush hours like 8-11, 17-21, or leave them empty.");

    const body: NewCity = {
      name: text("name"),
      time_zone: text("time_zone"),
      lat: centre[0],
      lon: centre[1],
      rush_kmh: Number(text("rush_kmh")),
      normal_kmh: Number(text("normal_kmh")),
      rush_hours: rushHours,
    };
    setSaving(true);
    setProblem("");
    try {
      const { data, error } = await api.POST("/cities", { body });
      if (data) return onAdded(data);
      setProblem(errorText(error));
    } catch {
      setProblem("The server cannot be reached. Your city was not confirmed, so please try again.");
    }
    setSaving(false);
  }

  return (
    <Dialog title="Add a city" onClose={onClose}>
      <form onSubmit={save} className="mt-4 space-y-4 text-sm">
        <label className="block">
          Name
          <input name="name" required maxLength={80} className="field" />
        </label>
        <label className="block">
          Time zone
          <input
            name="time_zone"
            required
            list="time-zones"
            defaultValue={timeZone}
            className="field"
          />
          <datalist id="time-zones">
            {Intl.supportedValuesOf("timeZone").map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
        </label>
        <label className="block">
          Map centre (latitude, longitude)
          <input name="centre" required placeholder="18.5204, 73.8567" className="field" />
          <span className="mt-1 block text-slate-500">
            In Google Maps, right-click the middle of the city and click the two numbers to copy them.
          </span>
        </label>
        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            Usual speed (km/h)
            <input name="normal_kmh" type="number" required min={1} max={120} step="any" className="field" />
          </label>
          <label className="block">
            Rush-hour speed (km/h)
            <input name="rush_kmh" type="number" required min={1} max={120} step="any" className="field" />
          </label>
        </div>
        <label className="block">
          Rush hours (24-hour clock)
          <input name="rush_hours" placeholder="8-11, 17-21" className="field" />
          <span className="mt-1 block text-slate-500">Leave empty if traffic is the same all day.</span>
        </label>
        <FormEnd problem={problem} saving={saving} save="Save city" />
      </form>
    </Dialog>
  );
}
