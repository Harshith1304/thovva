// Imports Overture Maps Foundation Places (CDLA-Permissive-2.0, free open data!) for Sircilla.
// Overture Maps usually has 5x-15x more small shops, restaurants, clinics, and salons than OpenStreetMap alone.
//
// How to fetch Sircilla Places GeoJSON (pick whichever is easiest):
//   Option A (zero install, browser): Open https://explore.overturemaps.org, pan to Sircilla, keep only "places" checked, click Download Visible.
//   Option B (Python CLI):            pip install overturemaps
//                                     overturemaps download --bbox=78.756,18.337,78.866,18.438 -f geojson --type=place -o scripts/.cache/overture-places.geojson
//   Option C (DuckDB):                See README section "Pulling more locations (Overture Maps)".
//
// Then run:
//   npm run data:overture
//   npm run data:build
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { inBBox, validCoord } from "./lib/geo.mjs";

const CFG = JSON.parse(readFileSync(new URL("./coverage.json", import.meta.url), "utf8"));
const CACHE_DIR = process.env.THOVVA_CACHE_DIR || "scripts/.cache";
mkdirSync(CACHE_DIR, { recursive: true });

const argFile = process.argv.find((a) => a.startsWith("--file="))?.slice(7);
const inputPath = argFile || join(CACHE_DIR, "overture-places.geojson");
const minConf = Number(process.argv.find((a) => a.startsWith("--min-confidence="))?.slice(17) || 0.35);

// Map Overture Maps taxonomy categories -> Thovva category IDs
const CAT_RULES = [
  [/hospital|emergency_room|nursing_home/, "hospital"],
  [/dentist|dental/, "dentist"],
  [/veterinarian|animal_hospital|pet_care/, "vet"],
  [/pharmacy|drugstore|chemist|medical_supply/, "pharmacy"],
  [/optician|optometrist|eyewear|optical/, "optical"],
  [/medical_lab|diagnostic|imaging|blood_bank/, "diagnostics"],
  [/clinic|doctor|physician|health_care|medical_center|health_service/, "clinic"],
  [/breakfast|brunch|diner|south_indian/, "tiffin"],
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

function classifyOverture(props, name) {
  const cats = props.categories || {};
  const list = [cats.primary, ...(cats.alternate || [])].filter(Boolean).join(" ").toLowerCase();
  const hay = `${list} ${name.toLowerCase()}`;
  for (const [re, cat] of CAT_RULES) {
    if (re.test(list)) return cat;
  }
  for (const [re, cat] of CAT_RULES) {
    if (re.test(hay)) return cat;
  }
  if (/shop|store|retail|traders|enterprise|emporium|bazaar/.test(hay)) return "general";
  return null;
}

if (!existsSync(inputPath)) {
  const [s, w, n, e] = CFG.expanded_bbox;
  console.log(`\nNo Overture file found at: ${inputPath}`);
  console.log(`\nTo pull MUCH more Sircilla locations legally from Overture Maps (CDLA-Permissive-2.0):`);
  console.log(`  1) Easiest (no install): https://explore.overturemaps.org`);
  console.log(`     -> Zoom to Sircilla (${CFG.center.lat}, ${CFG.center.lng}), enable only "places", click Download Visible.`);
  console.log(`     -> Save as ${inputPath}`);
  console.log(`  2) CLI (Python): pip install overturemaps`);
  console.log(`     -> overturemaps download --bbox=${w},${s},${e},${n} -f geojson --type=place -o ${inputPath}`);
  console.log(`  3) Then run: npm run data:overture && npm run data:build\n`);
  process.exit(0);
}

const rawText = readFileSync(inputPath, "utf8").trim();
let features = [];
if (rawText.startsWith("{")) {
  const parsed = JSON.parse(rawText);
  features = parsed.features || [];
} else {
  // GeoJSONSeq (newline-delimited GeoJSON)
  features = rawText.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

const today = new Date().toISOString().slice(0, 10);
const out = [];
let skippedNoCat = 0, skippedLowConf = 0, skippedOutside = 0;

for (const f of features) {
  const props = f.properties || {};
  const coords = f.geometry?.type === "Point" ? f.geometry.coordinates : null;
  if (!coords || !validCoord(coords[1], coords[0])) continue;
  const lat = coords[1], lng = coords[0];
  if (!inBBox(lat, lng, CFG.expanded_bbox, 0.002)) { skippedOutside++; continue; }

  const conf = typeof props.confidence === "number" ? props.confidence : 1;
  if (conf < minConf) { skippedLowConf++; continue; }

  const name = props.names?.primary || props.name || "";
  if (!name || name.length < 2) continue;

  const cat = classifyOverture(props, name);
  if (!cat) { skippedNoCat++; continue; }

  const addrObj = Array.isArray(props.addresses) ? props.addresses[0] : null;
  const address = addrObj?.freeform || [addrObj?.locality, addrObj?.postcode].filter(Boolean).join(", ") || undefined;
  const phone = Array.isArray(props.phones) ? props.phones[0] : props.phone || undefined;
  const website = Array.isArray(props.websites) ? props.websites[0] : props.website || undefined;

  out.push({
    id: `ov-${props.id || f.id || `${Math.round(lat * 1e5)}-${Math.round(lng * 1e5)}`}`.slice(0, 48),
    name: String(name).trim(),
    cat,
    lat: +lat.toFixed(6),
    lng: +lng.toFixed(6),
    address,
    phone,
    website,
    confidence: +conf.toFixed(2),
    source: "overture",
    retrieved: today,
  });
}

const dest = join(CACHE_DIR, "overture-raw.json");
writeFileSync(dest, JSON.stringify({ meta: { builtAt: new Date().toISOString(), input: inputPath, totalFeatures: features.length, minConf }, records: out }, null, 1));
console.log(`\nImported ${out.length} Overture places -> ${dest}`);
console.log(`Skipped: outside=${skippedOutside}, lowConfidence=${skippedLowConf}, unmappedCategory=${skippedNoCat}`);
console.log(`Next step: run  npm run data:build  to merge & deduplicate with OpenStreetMap + manual data.`);
