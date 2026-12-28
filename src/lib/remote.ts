import { supabase } from "./supabase";
import { parentOfChild } from "./categories";
import { distance } from "./geo";
import type { Landmark, Nagar, Place, Town } from "@/types";

type Row = {
  id: string; kind: "place" | "nagar" | "landmark"; name: string; name_te: string | null; category: string | null;
  nagar: string | null; address: string | null; phone: string | null; hours: string | null; lat: number; lng: number; created_at?: string;
};
export type Remote = { places: Place[]; nagars: Nagar[]; landmarks: Landmark[] };
const EMPTY: Remote = { places: [], nagars: [], landmarks: [] };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function toPlace(r: Row): Place | null {
  const parent = r.category ? parentOfChild(r.category)?.id : undefined;
  if (!r.category || !parent) return null;
  return { id: `s-${r.id}`, name: r.name, te: r.name_te ?? undefined, cat: r.category, parent, lat: r.lat, lng: r.lng, nagar: r.nagar ?? undefined, address: r.address ?? undefined, phone: r.phone ?? undefined, hours: r.hours ?? undefined, source: "manual", sources: [{ source: "community", id: r.id }], verification: "community-approved", updated: r.created_at?.slice(0, 10) };
}

/** Approved community suggestions. Returns nothing (never throws) if the database is not set up. */
export async function fetchRemote(): Promise<Remote> {
  if (!supabase) return EMPTY;
  try {
    const { data, error } = await supabase.from("public_places").select("*").limit(5000);
    if (error || !data) return EMPTY;
    const out: Remote = { places: [], nagars: [], landmarks: [] };
    for (const r of data as Row[]) {
      if (r.kind === "nagar") out.nagars.push({ slug: `n-${slug(r.name)}`, name: r.name, te: r.name_te ?? undefined, lat: r.lat, lng: r.lng });
      else if (r.kind === "landmark") out.landmarks.push({ id: `sl-${r.id}`, name: r.name, te: r.name_te ?? undefined, lat: r.lat, lng: r.lng });
      else { const p = toPlace(r); if (p) out.places.push(p); }
    }
    return out;
  } catch { return EMPTY; }
}

export async function fetchRemotePlace(uuid: string): Promise<Place | undefined> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(uuid)) return undefined;
  try {
    const { data } = await supabase.from("public_places").select("*").eq("id", uuid).eq("kind", "place").maybeSingle();
    return data ? toPlace(data as Row) ?? undefined : undefined;
  } catch { return undefined; }
}

export function mergeTown(town: Town, remote: Remote): Town {
  if (!remote.places.length && !remote.nagars.length && !remote.landmarks.length) return town;
  const nagars = [...town.nagars, ...remote.nagars.filter((n) => !town.nagars.some((x) => x.slug === n.slug))].sort((a, b) => a.name.localeCompare(b.name));
  const places = remote.places.map((p) => {
    if (p.nagar) return p;
    let best: string | undefined, bd = 1500;
    for (const n of nagars) { const d = distance(p, n); if (d < bd) { bd = d; best = n.slug; } }
    return best ? { ...p, nagar: best } : p;
  });
  return { ...town, nagars, landmarks: [...town.landmarks, ...remote.landmarks].sort((a, b) => a.name.localeCompare(b.name)), places: [...town.places, ...places] };
}
