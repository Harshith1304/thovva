import { supabase } from "./supabase";
import { parentOfChild } from "./categories";
import { distance } from "./geo";
import type { Landmark, Nagar, Place, PlacePatch, Town } from "@/types";

type Row = {
  id: string; kind: "place" | "nagar" | "landmark"; name: string; name_te: string | null; category: string | null;
  nagar: string | null; address: string | null; phone: string | null; hours: string | null; lat: number; lng: number; created_at?: string;
};
type OverrideRow = { place_id: string; patch: PlacePatch; updated_at: string };
type ConfirmAgg = { count: number; last: string };

export type Remote = {
  places: Place[];
  nagars: Nagar[];
  landmarks: Landmark[];
  overrides: Record<string, { patch: PlacePatch; updated_at: string }>;
  confirmations: Record<string, ConfirmAgg>;
};

const EMPTY: Remote = { places: [], nagars: [], landmarks: [], overrides: {}, confirmations: {} };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function toPlace(r: Row): Place | null {
  const parent = r.category ? parentOfChild(r.category)?.id : undefined;
  if (!r.category || !parent) return null;
  return {
    id: `s-${r.id}`,
    name: r.name,
    te: r.name_te ?? undefined,
    cat: r.category,
    parent,
    lat: r.lat,
    lng: r.lng,
    nagar: r.nagar ?? undefined,
    address: r.address ?? undefined,
    phone: r.phone ?? undefined,
    hours: r.hours ?? undefined,
    source: "community",
    sources: [{ source: "community", id: r.id }],
    verification: "community-approved",
    updated: r.created_at?.slice(0, 10),
  };
}

/** Applies a live admin-approved override patch onto a Place record. */
export function applyOverride(p: Place, ov?: { patch: PlacePatch; updated_at: string }, conf?: ConfirmAgg): Place {
  let out = p;
  if (ov?.patch) {
    const pt = ov.patch;
    const nextCat = pt.cat && parentOfChild(pt.cat) ? pt.cat : p.cat;
    const nextParent = parentOfChild(nextCat)?.id ?? p.parent;
    out = {
      ...out,
      ...(pt.name ? { name: pt.name } : {}),
      ...(pt.te !== undefined ? { te: pt.te || undefined } : {}),
      cat: nextCat,
      parent: nextParent,
      ...(pt.nagar !== undefined ? { nagar: pt.nagar || undefined, nagarMethod: pt.nagar ? "community" : out.nagarMethod } : {}),
      ...(pt.address !== undefined ? { address: pt.address || undefined } : {}),
      ...(pt.phone !== undefined ? { phone: pt.phone || undefined } : {}),
      ...(pt.hours !== undefined ? { hours: pt.hours || undefined } : {}),
      ...(pt.website !== undefined ? { website: pt.website || undefined } : {}),
      ...(typeof pt.lat === "number" && Number.isFinite(pt.lat) ? { lat: pt.lat } : {}),
      ...(typeof pt.lng === "number" && Number.isFinite(pt.lng) ? { lng: pt.lng } : {}),
      ...(pt.status ? { placeStatus: pt.status } : {}),
      ...(pt.duplicate_of !== undefined ? { duplicateOf: pt.duplicate_of || undefined } : {}),
      overrideUpdated: ov.updated_at?.slice(0, 10),
      verification: "community-edited",
    };
  }
  if (conf && conf.count > 0) {
    out = { ...out, confirmedCount: conf.count, lastConfirmed: conf.last.slice(0, 10) };
  }
  return out;
}

/** Fetches approved community entries, live admin-approved overrides, and confirmations. Never throws. */
export async function fetchRemote(): Promise<Remote> {
  if (!supabase) return EMPTY;
  try {
    const [placesRes, ovRes, confRes] = await Promise.all([
      supabase.from("public_places").select("*").limit(5000),
      supabase.from("place_overrides").select("place_id, patch, updated_at").limit(5000),
      supabase.from("place_confirmations").select("place_id, confirmed_at").limit(10000),
    ]);

    const out: Remote = { places: [], nagars: [], landmarks: [], overrides: {}, confirmations: {} };
    if (placesRes.data) {
      for (const r of placesRes.data as Row[]) {
        if (r.kind === "nagar") out.nagars.push({ slug: `n-${slug(r.name)}`, name: r.name, te: r.name_te ?? undefined, lat: r.lat, lng: r.lng });
        else if (r.kind === "landmark") out.landmarks.push({ id: `sl-${r.id}`, name: r.name, te: r.name_te ?? undefined, lat: r.lat, lng: r.lng });
        else { const p = toPlace(r); if (p) out.places.push(p); }
      }
    }
    if (ovRes.data) {
      for (const o of ovRes.data as OverrideRow[]) {
        out.overrides[o.place_id] = { patch: o.patch || {}, updated_at: o.updated_at };
      }
    }
    if (confRes.data) {
      for (const c of confRes.data as { place_id: string; confirmed_at: string }[]) {
        const cur = out.confirmations[c.place_id];
        if (!cur) out.confirmations[c.place_id] = { count: 1, last: c.confirmed_at };
        else {
          cur.count += 1;
          if (c.confirmed_at > cur.last) cur.last = c.confirmed_at;
        }
      }
    }
    return out;
  } catch {
    return EMPTY;
  }
}

export async function fetchRemotePlace(uuid: string): Promise<Place | undefined> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(uuid)) return undefined;
  try {
    const { data } = await supabase.from("public_places").select("*").eq("id", uuid).eq("kind", "place").maybeSingle();
    return data ? toPlace(data as Row) ?? undefined : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchPlaceLiveMeta(placeId: string): Promise<{ override?: { patch: PlacePatch; updated_at: string }; confirm?: ConfirmAgg }> {
  if (!supabase) return {};
  try {
    const [ov, cf] = await Promise.all([
      supabase.from("place_overrides").select("patch, updated_at").eq("place_id", placeId).maybeSingle(),
      supabase.from("place_confirmations").select("confirmed_at").eq("place_id", placeId),
    ]);
    const rows = (cf.data ?? []) as { confirmed_at: string }[];
    const last = rows.reduce((m, r) => (r.confirmed_at > m ? r.confirmed_at : m), "");
    return {
      override: ov.data ? { patch: (ov.data.patch || {}) as PlacePatch, updated_at: ov.data.updated_at } : undefined,
      confirm: rows.length ? { count: rows.length, last } : undefined,
    };
  } catch {
    return {};
  }
}

export function mergeTown(town: Town, remote: Remote): Town {
  const hasAny =
    remote.places.length ||
    remote.nagars.length ||
    remote.landmarks.length ||
    Object.keys(remote.overrides).length ||
    Object.keys(remote.confirmations).length;
  if (!hasAny) return town;

  const nagars = [...town.nagars, ...remote.nagars.filter((n) => !town.nagars.some((x) => x.slug === n.slug))].sort((a, b) => a.name.localeCompare(b.name));

  const inferNagar = (p: Place): Place => {
    if (p.nagar) return p;
    let best: string | undefined, bd = 1500;
    for (const n of nagars) { const d = distance(p, n); if (d < bd) { bd = d; best = n.slug; } }
    return best ? { ...p, nagar: best } : p;
  };

  const mergedStatic = town.places.map((p) => applyOverride(p, remote.overrides[p.id], remote.confirmations[p.id]));
  const mergedCommunity = remote.places.map((p) => inferNagar(applyOverride(p, remote.overrides[p.id], remote.confirmations[p.id])));

  return {
    ...town,
    nagars,
    landmarks: [...town.landmarks, ...remote.landmarks].sort((a, b) => a.name.localeCompare(b.name)),
    places: [...mergedStatic, ...mergedCommunity],
  };
}
