"use client";

import { useEffect, useRef } from "react";
import type { Vehicle } from "@/lib/api";
import { STATUSES } from "@/lib/status";
import { ago } from "@/lib/use-now";

export type Row = { vehicle: Vehicle; ageMs: number | null; noSignal: boolean };

type Props = {
  rows: Row[];
  selectedId?: string;
  onSelect: (id: string | undefined) => void;
  onEdit: (vehicle: Vehicle) => void;
};

export function VehicleList({ rows, selectedId, onSelect, onEdit }: Props) {
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((row) => (
        <VehicleRow
          key={row.vehicle.id}
          row={row}
          selected={row.vehicle.id === selectedId}
          onSelect={onSelect}
          onEdit={onEdit}
        />
      ))}
    </ul>
  );
}

function VehicleRow({
  row: { vehicle, ageMs, noSignal },
  selected,
  onSelect,
  onEdit,
}: { row: Row; selected: boolean } & Pick<Props, "onSelect" | "onEdit">) {
  const item = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // A vehicle chosen on the map may be far down the list.
    if (selected) item.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selected]);

  const { live } = vehicle;
  const status = STATUSES[vehicle.status];
  const facts = [
    ...(live?.facts ?? []),
    ...(live ? [{ label: "Speed", value: `${live.speed_kmh} km/h` }] : []),
    { label: "Highest load", value: `${vehicle.max_load_kg} kg` },
    { label: "Tracker", value: vehicle.tracker_id ?? "None" },
  ];

  return (
    <li ref={item} className={selected ? "bg-teal-50/60" : undefined}>
      <button
        aria-expanded={selected}
        onClick={() => onSelect(selected ? undefined : vehicle.id)}
        className="grid w-full grid-cols-[1fr_auto] gap-x-3 px-4 py-3 text-left text-sm hover:bg-slate-50"
      >
        <span className="font-medium">{vehicle.name}</span>
        <span className="tabular-nums">{live ? `${Math.round(live.battery_pct)}% battery` : ""}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-slate-600">
          <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: status.colour }} />
          {status.label}
        </span>
        <span className="mt-0.5 text-right text-slate-500">
          {noSignal && (
            <span className="mr-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">
              No signal
            </span>
          )}
          {ageMs === null ? "never reported" : ago(ageMs)}
        </span>
      </button>
      {selected && (
        <div className="px-4 pb-4 text-sm">
          {noSignal && live && (
            <p className="mb-2 text-amber-900">These values are old. They are the last ones the tracker sent.</p>
          )}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
            {facts.map((fact) => (
              <div key={fact.label} className="flex justify-between gap-2">
                <dt className="text-slate-500">{fact.label}</dt>
                <dd className="text-right">{fact.value}</dd>
              </div>
            ))}
          </dl>
          <button className="button-quiet mt-3" onClick={() => onEdit(vehicle)}>
            Edit
          </button>
        </div>
      )}
    </li>
  );
}
