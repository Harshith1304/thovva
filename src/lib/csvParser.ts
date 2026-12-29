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

// Comprehensive Overture Maps taxonomy -> Thovva category ID mapping
const OVERTURE_CAT_RULES: [RegExp, string][] = [
  [/hospital|emergency_room|nursing_home/, "hospital"],
  [/dentist|dental/, "dentist"],
  [/veterinarian|animal_hospital|pet_care/, "vet"],
  [/pharmacy|drugstore|chemist|medical_supply/, "pharmacy"],
  [/optician|optometrist|eyewear|optical/, "optical"],
  [/medical_lab|diagnostic|imaging|blood_bank/, "diagnostics"],
  [/clinic|doctor|physician|health_care|medical_center|health_service/, "clinic"],
  [/breakfast|brunch|diner|south_indian|tiffin/, "tiffin"],
  [/sweet|confectionery|candy|mithai|dessert/, "sweets"],
  [/bakery|cake|pastry/, "bakery"],
  [/ice_cream|gelato|frozen_yogurt/, "icecream"],
  [/juice|smoothie/, "juice"],
  [/tea_room|tea_house|chai/, "teastall"],
  [/cafe|coffee/, "cafe"],
  [/liquor|wine_shop|beer_wine/, "wineshop"],
  [/\bbar\b|pub|lounge|tavern/, "bar"],
  [/restaurant|fast_food|food_truck|biryani|pizza|burger|catering|food_court|dhaba|eatery/, "restaurant"],
  [/supermarket|hypermarket/, "supermarket"],
  [/grocery|convenience_store|kirana|food_store/, "kirana"],
  [/vegetable|produce|farmers_market|fruit/, "vegetables"],
  [/poultry|chicken/, "chicken"],
  [/seafood|fish_market/, "fish"],
  [/butcher|meat_shop|mutton/, "mutton"],
  [/dairy|milk/, "dairy"],
  [/shopping_mall|department_store|mall/, "mall"],
  [/fabric|textile|handloom|saree|silk|loom/, "handloom"],
  [/clothing|apparel|fashion|boutique|garment|bag_store/, "clothes"],
  [/shoe|footwear|sandal/, "footwear"],
  [/tailor|alteration|dressmaker/, "tailor"],
  [/mobile_phone|cell_phone|telecommunication_store|wireless/, "mobile"],
  [/jewelry|jewellery|gold|watch_store/, "jewellery"],
  [/electronics|computer_store|appliance|lighting/, "electronics"],
  [/hardware|paint|building_supply|lumber|plumbing_supply|tool/, "hardware"],
  [/furniture|home_decor|mattress|interior_design/, "furniture"],
  [/stationery|book_store|office_supply|gift_shop|variety/, "general"],
  [/driving_school/, "driving"],
  [/library/, "library"],
  [/college|university|polytechnic/, "college"],
  [/computer_training|it_training|coding/, "computer-institute"],
  [/tutoring|tuition/, "tuition"],
  [/coaching|training_center|test_prep|education_center/, "coaching"],
  [/school|kindergarten|preschool|academy/, "school"],
  [/bus_station|bus_depot/, "busstand"],
  [/bus_stop/, "busstop"],
  [/train_station|railway/, "railway"],
  [/gas_station|fuel|petrol/, "fuel"],
  [/ev_charging|charging_station/, "ev-charging"],
  [/car_rental|auto_rental|bike_rental/, "rental-vehicle"],
  [/taxi|cab/, "taxi"],
  [/parking/, "parking"],
  [/hotel|motel|lodge|guest_house|inn|hostel|lodging/, "lodge"],
  [/park|garden|botanical/, "park"],
  [/playground|stadium|sports_field/, "playground"],
  [/gym|fitness|yoga|health_club/, "gym"],
  [/movie_theater|cinema|theatre/, "cinema"],
  [/hindu_temple|temple|shrine/, "temple"],
  [/mosque|masjid/, "mosque"],
  [/church|cathedral|chapel/, "church"],
  [/wedding|banquet|event_venue|community_center|convention/, "function-hall"],
  [/beauty_salon|hair_salon|barber|spa|cosmetic/, "barber"],
  [/event_planning|dj|sound_system|tent|party_rental/, "tent-sound"],
  [/courier|shipping|printing|copy_shop|photo_studio|photography/, "courier"],
  [/car_repair|auto_repair|car_wash|auto_service/, "car-service"],
  [/motorcycle_repair|scooter_repair|bike_repair/, "bike-repair"],
  [/car_dealer|motorcycle_dealer|auto_dealer|showroom/, "showroom"],
  [/tire|tyre/, "tyres"],
  [/battery/, "battery"],
  [/repair|electrician|plumber|carpenter|mechanic|appliance_repair|laundry|dry_clean/, "repair"],
  [/accountant|chartered_accountant|tax_service|bookkeep/, "ca"],
  [/lawyer|attorney|legal|notary|advocate/, "legal"],
  [/real_estate|property_management/, "realestate"],
  [/travel_agency|tour_operator/, "travel-agency"],
  [/insurance/, "insurance"],
  [/financial_service|loan|mortgage|credit|microfinance/, "finance"],
  [/internet_service|broadband|cable_provider/, "isp"],
  [/police/, "police"],
  [/fire_station|fire_department/, "fire-station"],
  [/post_office/, "postoffice"],
  [/bank|atm|credit_union/, "bank"],
  [/courthouse|court/, "court"],
  [/government|civic|city_hall|town_hall|municipal/, "govt-office"],
  [/consulting|consultant|business_service/, "consultancy"],
];

const clamp = (val: string | undefined, max: number): string | undefined => {
  if (!val) return undefined;
  const s = val.trim().replace(/\s+/g, " ");
  return s ? s.slice(0, max) : undefined;
};

/** Parses nested objects/arrays that Overture Explorer vector-tile exports sometimes stringify as JSON. */
function maybeJson(v: any): any {
  if (typeof v !== "string") return v;
  const t = v.trim();
  if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
    try { return JSON.parse(t); } catch { return v; }
  }
  return v;
}

function classifyOvertureText(catText: string, name: string): string {
  const list = catText.toLowerCase();
  const hay = `${list} ${name.toLowerCase()}`;
  for (const [re, cat] of OVERTURE_CAT_RULES) if (re.test(list)) return cat;
  for (const [re, cat] of OVERTURE_CAT_RULES) if (re.test(hay)) return cat;
  return "general";
}

export function resolveCategoryId(raw: string | undefined, placeName = ""): string {
  if (!raw && !placeName) return "general";
  const s = (raw || "").trim().toLowerCase();
  if (s && VALID_CATS.has(s)) return s;
  if (s) {
    const spaced = s.replace(/[_-]+/g, " ");
    const byName = CHILDREN.find((c) => c.name.toLowerCase() === spaced || c.id.replace(/-/g, " ") === spaced);
    if (byName) return byName.id;
    const byAka = CHILDREN.find((c) => c.aka.some((a) => a.toLowerCase() === spaced || spaced.includes(a.toLowerCase())));
    if (byAka) return byAka.id;
  }
  return classifyOvertureText(s, placeName);
}

function parseGeoJsonFeature(f: any): ImportCandidate | null {
  if (!f || typeof f !== "object") return null;
  const p = f.properties || {};
  const gType = f.geometry?.type;
  let coords: any = null;
  if (gType === "Point") coords = f.geometry.coordinates;
  else if (gType === "MultiPoint" && Array.isArray(f.geometry.coordinates)) coords = f.geometry.coordinates[0];
  else return null; // skip non-point buildings/roads if user accidentally left another theme checked

  const lng = Array.isArray(coords) ? Number(coords[0]) : NaN;
  const lat = Array.isArray(coords) ? Number(coords[1]) : NaN;

  // Support nested objects, stringified JSON (Explorer vector tiles), and flattened keys
  const names = maybeJson(p.names);
  const name = clamp(
    String(names?.primary || p["names.primary"] || p["@name"] || p.name || p.title || ""),
    120,
  ) || "";

  const cats = maybeJson(p.categories);
  const catParts: string[] = [];
  if (cats?.primary) catParts.push(String(cats.primary));
  if (Array.isArray(cats?.alternate)) catParts.push(...cats.alternate.map(String));
  if (p["categories.primary"]) catParts.push(String(p["categories.primary"]));
  if (p.category) catParts.push(String(p.category));
  if (p.cat) catParts.push(String(p.cat));
  if (p.basic_category) catParts.push(String(p.basic_category));
  const rawCat = catParts.join(" ");
  const cat = p.cat && VALID_CATS.has(String(p.cat).toLowerCase())
    ? String(p.cat).toLowerCase()
    : resolveCategoryId(rawCat, name);

  const addresses = maybeJson(p.addresses);
  const addrObj = Array.isArray(addresses) ? addresses[0] : addresses && typeof addresses === "object" ? addresses : null;
  const rawAddr =
    addrObj?.freeform ||
    [addrObj?.locality, addrObj?.region, addrObj?.postcode].filter(Boolean).join(", ") ||
    p.address ||
    undefined;
  const address = clamp(rawAddr ? String(rawAddr) : undefined, 240);

  const phones = maybeJson(p.phones);
  const rawPhone = Array.isArray(phones) ? phones[0] : phones || p.phone || undefined;
  const phone = clamp(rawPhone ? String(rawPhone) : undefined, 40);

  const error = !name || name.length < 2
    ? "Missing name"
    : !Number.isFinite(lat) || !Number.isFinite(lng)
      ? "Bad coordinates"
      : !inSircillaBounds({ lat, lng })
        ? "Outside Sircilla bounds"
        : undefined;

  return {
    kind: "place",
    name,
    te: clamp(p.te || p.name_te, 120),
    cat,
    lat,
    lng,
    nagar: clamp(p.nagar, 80),
    address,
    phone,
    hours: clamp(p.hours, 160),
    error,
  };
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

/** Deduplicates identical name + near-identical coords within an uploaded batch. */
function dedupeBatch(list: ImportCandidate[]): ImportCandidate[] {
  const seen = new Set<string>();
  const out: ImportCandidate[] = [];
  for (const r of list) {
    if (r.error) { out.push(r); continue; }
    const key = `${r.kind}:${r.name.toLowerCase().replace(/[^a-z0-9]/g, "")}:${r.lat.toFixed(4)}:${r.lng.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

/**
 * Parses CSV / TSV (with or without header row), GeoJSON FeatureCollection,
 * or newline-delimited GeoJSONSeq (including Overture Maps Explorer exports!)
 * into validated import rows for the Admin bulk importer.
 */
export function parseBulkImport(text: string): ImportCandidate[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("{")) {
    try {
      const json = JSON.parse(trimmed);
      const features = Array.isArray(json.features)
        ? json.features
        : json.type === "Feature"
          ? [json]
          : [];
      return dedupeBatch(features.map(parseGeoJsonFeature).filter(Boolean) as ImportCandidate[]);
    } catch {
      // Fallback: newline-delimited GeoJSONSeq (multiple JSON objects, one per line)
      const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().startsWith("{"));
      const parsed: ImportCandidate[] = [];
      for (const line of lines) {
        try {
          const item = parseGeoJsonFeature(JSON.parse(line));
          if (item) parsed.push(item);
        } catch { /* skip malformed line */ }
      }
      if (parsed.length) return dedupeBatch(parsed);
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

  return dedupeBatch(dataRows.map((r): ImportCandidate => {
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
    const cat = kind === "place" ? resolveCategoryId(rawCat, name) : "";
    let error: string | undefined;
    if (!name || name.length < 2) error = "Name too short";
    else if (kind === "place" && (!cat || !parentOfChild(cat))) error = `Unknown category "${rawCat}"`;
    else if (!Number.isFinite(lat) || !Number.isFinite(lng)) error = "Missing or invalid lat/lng";
    else if (!inSircillaBounds({ lat, lng })) error = "Outside Sircilla bounds";

    return {
      kind,
      name: clamp(name, 120) || "",
      te: clamp(te, 120),
      cat,
      lat,
      lng,
      nagar: clamp(nagar, 80),
      address: clamp(address, 240),
      phone: clamp(phone, 40),
      hours: clamp(hours, 160),
      sourceUrl: clamp(sourceUrl, 500),
      error,
    };
  }));
}
