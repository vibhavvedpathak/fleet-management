// The words and colours of each vehicle status (T2). A colour never stands alone; the word is always next to it.
import type { Vehicle } from "./api";

export type Status = Vehicle["status"];

export const STATUSES: Record<Status, { label: string; colour: string }> = {
  parked: { label: "Parked", colour: "#64748b" },
  idle: { label: "Idle with rider", colour: "#2563eb" },
  to_pickup: { label: "Going to pickup", colour: "#b45309" },
  in_delivery: { label: "In delivery", colour: "#15803d" },
  returning: { label: "Returning", colour: "#7c3aed" },
  charging: { label: "Charging", colour: "#0e7490" },
  in_repair: { label: "In repair", colour: "#b91c1c" },
  unknown: { label: "Status unknown", colour: "#94a3b8" },
};

export const STATUS_ORDER = Object.keys(STATUSES) as Status[];
