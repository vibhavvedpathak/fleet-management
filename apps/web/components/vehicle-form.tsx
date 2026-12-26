"use client";

// Add a vehicle, or change one (C6). The same form does both.
import { useState, type FormEvent } from "react";
import { api, errorText, type City, type Vehicle, type VehicleType } from "@/lib/api";
import { Dialog, FormEnd } from "./dialog";

type Props = {
  vehicle?: Vehicle; // empty means a new one
  cityId: string;
  cities: City[];
  types: VehicleType[];
  onSaved: (vehicle: Vehicle) => void;
  onClose: () => void;
};

export function VehicleForm({ vehicle, cityId, cities, types, onSaved, onClose }: Props) {
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const body = {
      name: text("name"),
      type: text("type"),
      city_id: text("city_id"),
      max_load_kg: Number(text("max_load_kg")),
      battery_kwh: Number(text("battery_kwh")),
      tracker_id: text("tracker_id") || null,
    };
    setSaving(true);
    setProblem("");
    try {
      const { data, error } = vehicle
        ? await api.PUT("/vehicles/{vehicle_id}", { params: { path: { vehicle_id: vehicle.id } }, body })
        : await api.POST("/vehicles", { body });
      if (data) return onSaved(data);
      setProblem(errorText(error));
    } catch {
      setProblem("The server cannot be reached. Your change was not confirmed, so please try again.");
    }
    setSaving(false);
  }

  return (
    <Dialog title={vehicle ? `Edit ${vehicle.name}` : "Add a vehicle"} onClose={onClose}>
      <form onSubmit={save} className="mt-4 space-y-4 text-sm">
        <label className="block">
          Name
          <input name="name" required maxLength={80} defaultValue={vehicle?.name} className="field" />
        </label>
        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            Type
            <select name="type" defaultValue={vehicle?.type} className="field">
              {types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            City
            <select name="city_id" defaultValue={vehicle?.city_id ?? cityId} className="field">
              {cities.map((city) => (
                <option key={city.id} value={city.id}>
                  {city.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Highest load (kg)
            <input
              name="max_load_kg"
              type="number"
              required
              min={0.1}
              step="any"
              defaultValue={vehicle?.max_load_kg}
              className="field"
            />
          </label>
          <label className="block">
            Battery size (kWh)
            <input
              name="battery_kwh"
              type="number"
              required
              min={0.01}
              step="any"
              defaultValue={vehicle?.battery_kwh}
              className="field"
            />
          </label>
        </div>
        <label className="block">
          Tracker ID
          <input name="tracker_id" maxLength={60} defaultValue={vehicle?.tracker_id ?? ""} className="field" />
          <span className="mt-1 block text-slate-500">
            Leave empty if the vehicle has no tracker yet. It then shows &ldquo;no signal&rdquo;.
          </span>
        </label>
        <FormEnd problem={problem} saving={saving} save="Save vehicle" />
      </form>
    </Dialog>
  );
}
