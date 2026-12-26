"use client";

// Signs the user in, loads their company, and then shows the right screen for their role.
import { useCallback, useEffect, useState } from "react";
import { api, errorText, type City, type Me, type VehicleType } from "@/lib/api";
import { signOut, startLogin } from "@/lib/login";
import { Dashboard } from "./dashboard";

type State =
  | { step: "loading" }
  | { step: "failed"; message: string }
  | { step: "rider"; me: Me }
  | { step: "dispatcher"; me: Me; cities: City[]; types: VehicleType[] };

async function load(): Promise<State> {
  try {
    await startLogin();
    const me = await api.GET("/me");
    if (!me.data) return { step: "failed", message: errorText(me.error) };
    if (me.data.role === "rider") return { step: "rider", me: me.data };
    const [cities, types] = await Promise.all([api.GET("/cities"), api.GET("/vehicle-types")]);
    if (!cities.data || !types.data) return { step: "failed", message: errorText(cities.error ?? types.error) };
    return { step: "dispatcher", me: me.data, cities: cities.data, types: types.data };
  } catch {
    return { step: "failed", message: "The server cannot be reached. Check that the app is running." };
  }
}

export function Start({ mapsKey }: { mapsKey: string }) {
  const [state, setState] = useState<State>({ step: "loading" });

  useEffect(() => {
    let current = true; // ignore the answer if this screen is already gone
    void load().then((next) => current && setState(next));
    return () => {
      current = false;
    };
  }, []);

  const retry = useCallback(() => {
    setState({ step: "loading" });
    void load().then(setState);
  }, []);

  if (state.step === "dispatcher") {
    return <Dashboard me={state.me} firstCities={state.cities} types={state.types} mapsKey={mapsKey} />;
  }

  return (
    <main className="grid min-h-screen place-items-center p-6">
      {state.step === "loading" && (
        <p role="status" className="text-slate-600">
          Signing you in…
        </p>
      )}
      {state.step === "failed" && (
        <div role="alert" className="max-w-sm text-center">
          <h1 className="text-lg font-semibold">The dashboard could not open</h1>
          <p className="mt-2 text-slate-600">{state.message}</p>
          <div className="mt-4 flex justify-center gap-2">
            <button className="button-main" onClick={retry}>
              Try again
            </button>
            <button className="button-quiet" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      )}
      {state.step === "rider" && (
        <div className="max-w-sm text-center">
          <h1 className="text-lg font-semibold">Hello {state.me.name}</h1>
          <p className="mt-2 text-slate-600">
            You are signed in as a rider of {state.me.company.name}. This dashboard is for dispatchers only.
          </p>
          <button className="button-quiet mt-4" onClick={signOut}>
            Sign out
          </button>
        </div>
      )}
    </main>
  );
}
