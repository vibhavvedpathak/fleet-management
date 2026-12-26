// Calls to our api. The types in api/types.ts are generated from the backend, so a wrong field name
// is found by the type check instead of by a user.
import createClient from "openapi-fetch";
import type { components, paths } from "@/api/types";
import { currentToken } from "./login";

export type Me = components["schemas"]["Me"];
// openapi-fetch returns the [from, to] pairs of rush_hours as plain lists of numbers.
export type City = Omit<components["schemas"]["CityOut"], "rush_hours"> & { rush_hours: number[][] };
export type Vehicle = components["schemas"]["VehicleOut"];
export type VehicleType = components["schemas"]["VehicleTypeOut"];
export type NewCity = components["schemas"]["NewCity"];

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export const api = createClient<paths>({ baseUrl: API_URL });

api.use({
  async onRequest({ request }) {
    request.headers.set("Authorization", `Bearer ${await currentToken()}`);
    return request;
  },
});

/** Turns an error answer from the api into text for the user. */
export function errorText(error: unknown): string {
  const detail = (error as { detail?: unknown } | undefined)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item: { loc?: unknown[]; msg?: string }) => {
        const message = (item.msg ?? "").replace(/^Value error, /, "");
        const field = item.loc?.[1];
        return typeof field === "string" ? `${field.replaceAll("_", " ")}: ${message}` : message;
      })
      .join(" ");
  }
  return "Something went wrong. Please try again.";
}
