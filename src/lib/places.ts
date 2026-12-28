import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Place, Town } from "@/types";
import { applyOverride, fetchPlaceLiveMeta, fetchRemote, fetchRemotePlace, mergeTown } from "./remote";

let cached: Town | null = null;
/** The static data built by `npm run data:build` (OpenStreetMap + Overture + manual files). */
export function getTown(): Town {
  if (!cached) cached = JSON.parse(readFileSync(join(process.cwd(), "public", "data", "town.json"), "utf8")) as Town;
  return cached;
}

/** Static data plus approved community suggestions, live overrides, and confirmation counts. */
export async function getTownLive(): Promise<Town> {
  return mergeTown(getTown(), await fetchRemote());
}

export async function resolvePlace(id: string): Promise<Place | undefined> {
  const fixed = getTown().places.find((p) => p.id === id);
  const base = fixed ?? (id.startsWith("s-") ? await fetchRemotePlace(id.slice(2)) : undefined);
  if (!base) return undefined;
  const meta = await fetchPlaceLiveMeta(id);
  return applyOverride(base, meta.override, meta.confirm);
}
