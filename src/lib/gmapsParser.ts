import type { LatLng } from "@/types";

export const SIRCILLA_BOUNDS = { minLat: 18.0, maxLat: 18.8, minLng: 78.4, maxLng: 79.3 };

export function inSircillaBounds(p: LatLng): boolean {
  return p.lat >= SIRCILLA_BOUNDS.minLat && p.lat <= SIRCILLA_BOUNDS.maxLat && p.lng >= SIRCILLA_BOUNDS.minLng && p.lng <= SIRCILLA_BOUNDS.maxLng;
}

export type ParsedMapInput = { lat: number; lng: number; name?: string; sourceUrl?: string; inBounds: boolean };

/**
 * Extracts coordinates (and place name when available) from a pasted Google Maps link,
 * Apple Maps link, OpenStreetMap link, or raw "lat, lng" coordinates.
 * Pure client-side URL parsing — never scrapes external websites.
 */
export function parseMapLinkOrCoords(input: string): ParsedMapInput | null {
  const raw = input.trim();
  if (!raw) return null;

  let lat: number | undefined;
  let lng: number | undefined;
  let name: string | undefined;

  // 1) Raw "18.3895, 78.8091" (or space-separated)
  const rawMatch = raw.match(/^(-?\d{1,2}\.\d+)\s*[, ]\s*(-?\d{1,3}\.\d+)$/);
  if (rawMatch) {
    lat = parseFloat(rawMatch[1]);
    lng = parseFloat(rawMatch[2]);
  }

  // 2) Google Maps exact pin "!3d18.3895!4d78.8091" (preferred over viewport @lat,lng!)
  if (lat === undefined) {
    const bangMatch = raw.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
    if (bangMatch) {
      lat = parseFloat(bangMatch[1]);
      lng = parseFloat(bangMatch[2]);
    }
  }

  // 3) Google Maps URL place name "/maps/place/Name+Here/..."
  const nameMatch = raw.match(/\/maps\/place\/([^/@?]+)/i);
  if (nameMatch) {
    try {
      const decoded = decodeURIComponent(nameMatch[1].replace(/\+/g, " ")).trim();
      if (decoded && !/^-?\d+(\.\d+)?[, ]+-?\d+(\.\d+)?$/.test(decoded)) {
        name = decoded.slice(0, 120);
      }
    } catch { /* ignore bad encoding */ }
  }

  // 4) Query parameters: ?q=lat,lng, ?query=lat,lng, ?ll=lat,lng, ?destination=lat,lng
  if (lat === undefined) {
    const qMatch = raw.match(/[?&](?:q|query|ll|destination|center|mlat)=(-?\d{1,2}\.\d+)(?:%2C|,|\s)+(-?\d{1,3}\.\d+)/i);
    if (qMatch) {
      lat = parseFloat(qMatch[1]);
      lng = parseFloat(qMatch[2]);
    }
  }

  // 5) Google Maps viewport "@18.3895,78.8091,17z"
  if (lat === undefined) {
    const atMatch = raw.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
    if (atMatch) {
      lat = parseFloat(atMatch[1]);
      lng = parseFloat(atMatch[2]);
    }
  }

  // 6) OpenStreetMap hash "#map=17/18.3895/78.8091"
  if (lat === undefined) {
    const osmMatch = raw.match(/#map=\d+\/(-?\d{1,2}\.\d+)\/(-?\d{1,3}\.\d+)/);
    if (osmMatch) {
      lat = parseFloat(osmMatch[1]);
      lng = parseFloat(osmMatch[2]);
    }
  }

  if (lat === undefined || lng === undefined || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  const isUrl = /^https?:\/\//i.test(raw);
  return {
    lat: +lat.toFixed(6),
    lng: +lng.toFixed(6),
    name,
    sourceUrl: isUrl ? raw.slice(0, 500) : undefined,
    inBounds: inSircillaBounds({ lat, lng }),
  };
}

export type NominatimHit = { displayName: string; name: string; lat: number; lng: number; type?: string };

/** Searches OpenStreetMap Nominatim strictly around Sircilla (free, open, rate-friendly). */
export async function searchSircillaOSM(query: string): Promise<NominatimHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&bounded=1&viewbox=78.73,18.46,78.89,18.31&q=${encodeURIComponent(`${q}, Sircilla`)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Search unavailable");
  const json = (await res.json()) as Array<{ display_name: string; name?: string; lat: string; lon: string; type?: string }>;
  return json.map((h) => ({
    displayName: h.display_name,
    name: h.name || h.display_name.split(",")[0].trim(),
    lat: +parseFloat(h.lat).toFixed(6),
    lng: +parseFloat(h.lon).toFixed(6),
    type: h.type,
  })).filter((h) => Number.isFinite(h.lat) && Number.isFinite(h.lng));
}
