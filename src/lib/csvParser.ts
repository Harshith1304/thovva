import { CHILDREN, parentOfChild } from "./categories";
import { inSircillaBounds, parseMapLinkOrCoords } from "./gmapsParser";

export type ImportCandidate = {
  kind: "place" | "nagar" | "landmark";
  name: string;
  te?: string;
  cat: string;
  lat: number;
  lng: number;
  nagar?: string;
  address?: string;
  phone?: string;
  hours?: string;
  details?: string;
  sourceUrl?: string;
  error?: string;
};

const VALID_CATS = new Set(CHILDREN.map((c) => c.id));

export function resolveCategoryId(raw: string | undefined): string {
  if (!raw) return "general";
  const s = raw.trim().toLowerCase();
  if (VALID_CATS.has(s)) return s;
  const byName = CHILDREN.find((c) => c.name.toLowerCase() === s || c.id.replace(/-/g, " ") === s);
  if (byName) return byName.id;
  const byAka = CHILDREN.find((c) => c.aka.some((a) => a.toLowerCase() === s || s.includes(a.toLowerCase())));
  if (byAka) return byAka.id;
  return "";
}

function parseDelimited(text: string): string[][] {
  const firstLine = text.split(/\r?\n/)[0] || "";
  const delim = firstLine.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delim) { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

/**
 * Parses CSV / TSV (with or without header row) or GeoJSON (including Overture Maps exports!)
 * into validated import rows for the Admin bulk importer.
 */
export function parseBulkImport(text: string): ImportCandidate[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // GeoJSON FeatureCollection or single GeoJSONSeq
  if (trimmed.startsWith("{")) {
    try {
      const json = JSON.parse(trimmed);
      const features = Array.isArray(json.features) ? json.features : [];
      return features.map((f: any): ImportCandidate => {
        const p = f.properties || {};
        const coords = f.geometry?.type === "Point" ? f.geometry.coordinates : null;
        const lng = coords ? Number(coords[0]) : NaN;
        const lat = coords ? Number(coords[1]) : NaN;
        const name = String(p.names?.primary || p.name || "").trim();
        const rawCat = String(p.categories?.primary || p.cat || p.category || "");
        const cat = resolveCategoryId(rawCat) || "general";
        const addrObj = Array.isArray(p.addresses) ? p.addresses[0] : null;
        const address = addrObj?.freeform || p.address || undefined;
        const phone = Array.isArray(p.phones) ? p.phones[0] : p.phone || undefined;
        const error = !name ? "Missing name" : !Number.isFinite(lat) || !Number.isFinite(lng) ? "Bad coordinates" : !inSircillaBounds({ lat, lng }) ? "Outside Sircilla bounds" : undefined;
        return { kind: "place", name, te: p.te || p.name_te || undefined, cat, lat, lng, nagar: p.nagar || undefined, address, phone, hours: p.hours || undefined, error };
      });
    } catch {
      return [];
    }
  }

  const rows = parseDelimited(trimmed);
  if (!rows.length) return [];

  const firstLower = rows[0].map((c) => c.toLowerCase());
  const hasHeader = firstLower.some((c) => ["name", "cat", "category", "lat", "latitude", "lng", "lon", "maps_url", "url"].includes(c));
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const col = (r: string[], ...names: string[]) => {
    if (!hasHeader) return "";
    for (const n of names) {
      const idx = firstLower.indexOf(n);
      if (idx >= 0 && r[idx] != null) return r[idx].trim();
    }
    return "";
  };

  return dataRows.map((r): ImportCandidate => {
    let name = "", te = "", rawCat = "", nagar = "", hours = "", address = "", phone = "", sourceUrl = "", kindRaw = "place";
    let lat = NaN, lng = NaN;

    if (hasHeader) {
      name = col(r, "name", "title", "place");
      te = col(r, "te", "name_te", "telugu");
      rawCat = col(r, "cat", "category", "kind", "type");
      kindRaw = col(r, "record_kind", "entry_kind") || "place";
      nagar = col(r, "nagar", "area", "locality");
      hours = col(r, "hours", "opening_hours", "timings");
      address = col(r, "address", "addr", "street");
      phone = col(r, "phone", "mobile", "tel");
      sourceUrl = col(r, "url", "maps_url", "gmaps", "link", "source_url");
      const latStr = col(r, "lat", "latitude");
      const lngStr = col(r, "lng", "lon", "longitude");
      lat = parseFloat(latStr);
      lng = parseFloat(lngStr);
      if ((!Number.isFinite(lat) || !Number.isFinite(lng)) && sourceUrl) {
        const parsed = parseMapLinkOrCoords(sourceUrl);
        if (parsed) { lat = parsed.lat; lng = parsed.lng; if (!name && parsed.name) name = parsed.name; }
      }
    } else {
      // Headerless shorthand: "name, cat, lat, lng" OR "name, cat, google_maps_url"
      name = r[0] || "";
      rawCat = r[1] || "general";
      if (r[2] && /https?:|@|!3d/i.test(r[2])) {
        sourceUrl = r[2];
        const parsed = parseMapLinkOrCoords(r[2]);
        if (parsed) { lat = parsed.lat; lng = parsed.lng; }
        nagar = r[3] || "";
        phone = r[4] || "";
      } else {
        lat = parseFloat(r[2] || "");
        lng = parseFloat(r[3] || "");
        nagar = r[4] || "";
        phone = r[5] || "";
        hours = r[6] || "";
        address = r[7] || "";
      }
    }

    const kind: "place" | "nagar" | "landmark" = kindRaw === "nagar" ? "nagar" : kindRaw === "landmark" ? "landmark" : "place";
    const cat = kind === "place" ? resolveCategoryId(rawCat) : "";
    let error: string | undefined;
    if (!name || name.length < 2) error = "Name too short";
    else if (kind === "place" && (!cat || !parentOfChild(cat))) error = `Unknown category "${rawCat}"`;
    else if (!Number.isFinite(lat) || !Number.isFinite(lng)) error = "Missing or invalid lat/lng";
    else if (!inSircillaBounds({ lat, lng })) error = "Outside Sircilla bounds";

    return {
      kind, name: name.slice(0, 120), te: te || undefined, cat,
      lat, lng, nagar: nagar || undefined, address: address || undefined,
      phone: phone || undefined, hours: hours || undefined,
      sourceUrl: sourceUrl || undefined, error,
    };
  });
}
