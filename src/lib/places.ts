import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Place, Town } from "@/types";
import { fetchRemote, fetchRemotePlace, mergeTown } from "./remote";

let cached: Town | null = null;
/** The static data built by `npm run data:build` (OpenStreetMap + your manual files). */
export function getTown(): Town {
  if (!cached) cached = JSON.parse(readFileSync(join(process.cwd(), "public", "data", "town.json"), "utf8")) as Town;
  return cached;
}
/** Static data plus approved community suggestions. */
export async function getTownLive(): Promise<Town> { return mergeTown(getTown(), await fetchRemote()); }

export async function resolvePlace(id: string): Promise<Place | undefined> {
  const fixed = getTown().places.find((p) => p.id === id);
  if (fixed) return fixed;
  return id.startsWith("s-") ? fetchRemotePlace(id.slice(2)) : undefined;
}
