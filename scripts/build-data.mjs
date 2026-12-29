// Turns raw OpenStreetMap data + manual files into public/data/town.json, with validation, provenance and duplicate detection.
//   npm run data:build
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import OpeningHours from "opening_hours";
import { classify, isLandmark, namesOf, contactOf, addressOf } from "./lib/osm-classify.mjs";
import { haversine, validCoord, inBBox } from "./lib/geo.mjs";
import { normalizeName, isTelugu } from "./lib/normalize.mjs";
import { dedupe } from "./lib/dedupe.mjs";

const CACHE_DIR = process.env.THOVVA_CACHE_DIR || "scripts/.cache";
const LOG_DIR = process.env.THOVVA_LOG_DIR || "scripts/logs";
const OUT_DIR = process.env.THOVVA_OUT_DIR || "public/data";
const MANUAL_DIR = process.env.THOVVA_MANUAL_DIR || "manual";
mkdirSync(LOG_DIR, { recursive: true }); mkdirSync(OUT_DIR, { recursive: true });

const read = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fb);
const CFG = JSON.parse(readFileSync(new URL("./coverage.json", import.meta.url), "utf8"));
const POLICY = read("scripts/providers/policy.json", {});
const cats = read("src/data/categories.json");
const parentOf = {}, kindName = {};
for (const p of cats.parents) for (const c of p.children) { parentOf[c.id] = p.id; kindName[c.id] = c.name; }

const logFile = (f) => join(LOG_DIR, f);
for (const f of ["build-imported.jsonl", "build-invalid.jsonl", "build-skipped.jsonl"]) writeFileSync(logFile(f), "");
const logTo = (f, o) => appendFileSync(logFile(f), JSON.stringify(o) + "\n");

const rawPath = existsSync(join(CACHE_DIR, "osm-raw.json")) ? join(CACHE_DIR, "osm-raw.json") : "scripts/.osm-raw.json";
let raw = read(rawPath, { meta: {}, elements: [] });
if (!raw.elements.length && existsSync("scripts/.osm-cache.json")) {
  const legacy = read("scripts/.osm-cache.json", {});
  const seen = new Map();
  for (const list of Object.values(legacy)) {
    if (Array.isArray(list)) for (const e of list) if (e?.type && e?.id) seen.set(`${e.type}/${e.id}`, e);
  }
  raw = { meta: { mode: "legacy-cache", builtAt: new Date().toISOString() }, elements: [...seen.values()] };
  console.log(`Loaded ${raw.elements.length} unique elements from scripts/.osm-cache.json`);
}
if (!raw.elements.length) console.warn("No OSM data found. Run  npm run data:osm  first (continuing with Overture/manual data only).");
const overtureRaw = read(join(CACHE_DIR, "overture-raw.json"), { meta: {}, records: [] });
const retrieved = (raw.meta?.oldestJob || new Date().toISOString()).slice(0, 10);
const today = new Date().toISOString().slice(0, 10);

const toSlug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const centre = (e) => (e.lat != null ? { lat: e.lat, lng: e.lon } : e.center ? { lat: e.center.lat, lng: e.center.lon } : null);
const src = (source, id, ret) => ({ source, id, licence: POLICY[source]?.licence ?? "unknown", ...(ret ? { retrieved: ret } : source === "osm" ? { retrieved } : {}) });
const KEEP_UNNAMED = new Set(["bank", "busstop", "busstand", "autostand", "taxi", "fuel", "ev-charging", "hospital", "clinic", "pharmacy", "school", "college", "police", "govt-office", "revenue", "collectorate", "electricity", "welfare", "municipal", "fire-station", "court", "postoffice", "ration", "railway", "temple", "mosque", "church", "park", "playground", "function-hall", "cinema"]);

const invalid = [], skipped = {}, skipSamples = [];
const reject = (id, reason, extra = {}) => { invalid.push({ id, reason }); logTo("build-invalid.jsonl", { id, reason, ...extra }); };
const skip = (id, reason) => { skipped[reason] = (skipped[reason] || 0) + 1; if (skipSamples.length < 5000) logTo("build-skipped.jsonl", { id, reason }); };

// ---- 1. OpenStreetMap elements -> records -----------------------------------------------------------------
const NAGAR_PLACE = /^(suburb|neighbourhood|quarter|locality|hamlet|city_block)$/;
const nagars = new Map(), landmarks = new Map(), streets = new Map();
let osmRecords = [];
for (const e of raw.elements) {
  const t = e.tags || {};
  const osmId = `${e.type}/${e.id}`;
  const id = `osm-${e.type}-${e.id}`;
  const c = centre(e);
  if (!c || !validCoord(c.lat, c.lng)) { reject(id, "bad_coordinates"); continue; }
  const nm = namesOf(t);

  if (t.place && NAGAR_PLACE.test(t.place) && nm.any) {
    const slug = nm.en ? toSlug(nm.en) : `n-${e.id}`;
    nagars.set(slug || `n-${e.id}`, { slug: slug || `n-${e.id}`, name: nm.en || nm.te, te: nm.te, ...c, source: "osm", osm: osmId });
    continue;
  }
  if (e.type === "way" && t.highway && nm.any) {
    const k = normalizeName(nm.en || nm.te);
    const s = streets.get(k) ?? { name: nm.en || nm.te, te: nm.te, ...c, highway: t.highway, segments: 0 };
    s.segments++; streets.set(k, s);
    continue;
  }
  if (isLandmark(t)) landmarks.set(id, { id, name: nm.en || nm.te || nm.alt, te: nm.te, ...c, source: "osm" });

  const r = classify(t);
  if (r.skip) { if (!isLandmark(t)) skip(id, r.skip); continue; }
  if (!nm.any && !KEEP_UNNAMED.has(r.cat)) { skip(id, `unnamed:${r.cat}`); continue; }

  const ad = addressOf(t), ct = contactOf(t);
  osmRecords.push({
    id, name: nm.any || kindName[r.cat], te: nm.te && nm.te !== nm.any ? nm.te : undefined, generic: !nm.any, cat: r.cat, parent: parentOf[r.cat], ...c,
    address: ad.address, street: ad.street, ward: ad.ward, localityTag: ad.locality, phone: ct.phone, website: ct.website, hours: t.opening_hours,
    source: "osm", sources: [src("osm", osmId)], verification: "source-derived", updated: retrieved,
  });
}

// ---- 1b. Overture Maps Places (optional open dataset, CDLA-Permissive-2.0) ----------------------------------
const overtureRecords = [];
for (const p of overtureRaw.records || []) {
  if (!p.name || !parentOf[p.cat]) { reject(p.id || "(overture)", `overture_bad_category:${p.cat}`); continue; }
  if (!validCoord(p.lat, p.lng)) { reject(p.id || p.name, "overture_bad_coordinates"); continue; }
  overtureRecords.push({
    id: p.id, name: p.name, cat: p.cat, parent: parentOf[p.cat], lat: p.lat, lng: p.lng,
    address: p.address, phone: p.phone, website: p.website,
    source: "overture", sources: [src("overture", p.id, p.retrieved || today)], verification: "source-derived", updated: p.retrieved || today,
  });
}

// ---- 2. Manual layers (admin survey) -------------------------------------------------------------------------
function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some((x) => x.trim())) rows.push(row);
  const [head, ...rest] = rows;
  return head ? rest.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()]))) : [];
}
const manualPlaces = read(join(MANUAL_DIR, "places.json"), []);
const csvPath = join(MANUAL_DIR, "places.csv");
if (existsSync(csvPath)) for (const r of parseCsv(readFileSync(csvPath, "utf8"))) manualPlaces.push({ name: r.name, te: r.te || undefined, cat: r.cat, lat: parseFloat(r.lat), lng: parseFloat(r.lng), nagar: r.nagar || undefined, hours: r.hours || undefined, address: r.address || undefined, phone: r.phone || undefined });
for (const n of read(join(MANUAL_DIR, "nagars.json"), [])) nagars.set(n.slug, { ...n, source: "manual" });
for (const l of read(join(MANUAL_DIR, "landmarks.json"), [])) landmarks.set(l.id, { ...l, source: "manual" });

const manualRecords = [], replaces = [];
for (const p of manualPlaces) {
  const ref = p.id || p.name || "(unnamed row)";
  if (!p.name || !parentOf[p.cat]) { reject(ref, !p.name ? "manual_no_name" : `manual_unknown_category:${p.cat}`); continue; }
  if (!validCoord(p.lat, p.lng)) { reject(ref, "manual_bad_coordinates"); continue; }
  const id = p.id || `m-${toSlug(p.name)}-${Math.round(p.lat * 1e4)}`;
  if (p.replaces) replaces.push(p.replaces);
  manualRecords.push({ ...p, id, parent: parentOf[p.cat], source: "manual", sources: [src("manual", id)], verification: "admin-entered", updated: today, nagarMethod: p.nagar ? "manual" : undefined });
}
osmRecords = osmRecords.filter((r) => !replaces.includes(r.id));

// ---- 3. Validation ----------------------------------------------------------------------------------------------
const cov = CFG.expanded_bbox;
const validateHours = (h) => { try { new OpeningHours(h); return true; } catch { return false; } };
let records = [];
for (const r of [...osmRecords, ...overtureRecords, ...manualRecords]) {
  if (!inBBox(r.lat, r.lng, cov, 0.002)) { reject(r.id, "outside_coverage", { name: r.name, lat: r.lat, lng: r.lng }); continue; }
  if (r.hours && !validateHours(r.hours)) { logTo("build-invalid.jsonl", { id: r.id, reason: "invalid_opening_hours_dropped", hours: r.hours }); r.hours = undefined; }
  if (r.website && !/^https?:\/\//i.test(r.website)) r.website = /^[\w-]+(\.[\w-]+)+/.test(r.website) ? `https://${r.website}` : undefined;
  if (r.phone && !/\d{5,}/.test(r.phone.replace(/\D/g, ""))) r.phone = undefined;
  records.push(r);
}

// ---- 4. Duplicate detection (never merges on coordinates alone; see scripts/lib/dedupe.mjs) ---------------------
const before = records.length;
const dd = dedupe(records);
records = dd.records;
const dupByClass = {};
for (const m of dd.merges) dupByClass[m.class] = (dupByClass[m.class] || 0) + 1;
for (const m of dd.candidates) dupByClass[m.cls] = (dupByClass[m.cls] || 0) + 1;
writeFileSync(logFile("build-duplicates.json"), JSON.stringify({ note: "merges were applied automatically (exact, high). candidates need human review; nothing was merged for them.", merges: dd.merges, candidates: dd.candidates }, null, 1));

// ---- 5. Locality (only what the data supports) ----------------------------------------------------------------------
const nagarList = [...nagars.values()];
const byName = new Map();
for (const n of nagarList) { byName.set(normalizeName(n.name), n.slug); if (n.te) byName.set(normalizeName(n.te), n.slug); }
for (const r of records) {
  if (r.nagar) { r.nagarMethod ||= "manual"; }
  else if (r.localityTag && byName.has(normalizeName(r.localityTag))) { r.nagar = byName.get(normalizeName(r.localityTag)); r.nagarMethod = "source"; }
  else if (CFG.nagar_infer_m > 0) {
    let best = null, bd = CFG.nagar_infer_m;
    for (const n of nagarList) { const d = haversine(r, n); if (d < bd) { bd = d; best = n.slug; } }
    if (best) { r.nagar = best; r.nagarMethod = "inferred-nearest"; }
  }
  delete r.localityTag; delete r.generic;
  for (const k of Object.keys(r)) if (r[k] === undefined || r[k] === null) delete r[k];
}
records.sort((a, b) => a.name.localeCompare(b.name));
for (const r of records) logTo("build-imported.jsonl", { id: r.id, name: r.name, cat: r.cat, sources: r.sources.map((s) => s.source) });

// ---- 6. Output + report ---------------------------------------------------------------------------------------------------
const inCov = (x) => inBBox(x.lat, x.lng, cov, 0.002);
const nagarsOut = nagarList.filter(inCov).sort((a, b) => a.name.localeCompare(b.name));
const landmarksOut = [...landmarks.values()].filter(inCov).sort((a, b) => a.name.localeCompare(b.name));
const sourcesUsed = [...new Set(records.flatMap((r) => r.sources.map((s) => s.source)))];
const town = {
  generatedAt: new Date().toISOString(),
  center: CFG.center,
  meta: { coverage: raw.meta?.mode ? { mode: raw.meta.mode, areaId: raw.meta.areaId ?? null, bbox: cov } : { bbox: cov }, osmRetrieved: retrieved, attribution: Object.fromEntries(sourcesUsed.map((s) => [s, { label: POLICY[s]?.label, licence: POLICY[s]?.licence, url: POLICY[s]?.url }])) },
  nagars: nagarsOut.map(({ osm, ...n }) => n), landmarks: landmarksOut, places: records,
};
writeFileSync(join(OUT_DIR, "town.json"), JSON.stringify(town));
const streetsOut = [...streets.values()].filter(inCov).sort((a, b) => a.name.localeCompare(b.name));
const streetsPath = join(OUT_DIR, "streets.json");
if (streetsOut.length > 0 || !existsSync(streetsPath)) {
  const existingCount = existsSync(streetsPath) ? (read(streetsPath, []).length || 0) : 0;
  if (raw.meta?.mode !== "legacy-cache" || streetsOut.length >= existingCount) {
    writeFileSync(streetsPath, JSON.stringify(streetsOut));
  }
}

const count = (arr, f) => arr.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
const report = {
  at: new Date().toISOString(), osmRawElements: raw.elements.length, osmMissingJobs: raw.meta?.missing ?? [],
  records: records.length, named: records.filter((r) => r.name !== kindName[r.cat]).length, withHours: records.filter((r) => r.hours).length, withPhone: records.filter((r) => r.phone).length,
  withNagar: records.filter((r) => r.nagar).length, withNagarFromSource: records.filter((r) => r.nagarMethod === "source" || r.nagarMethod === "manual").length, withStreetTag: records.filter((r) => r.street).length,
  byGroup: count(records, (r) => r.parent), byKind: count(records, (r) => r.cat), bySource: count(records.flatMap((r) => r.sources), (s) => s.source),
  nagars: nagarsOut.length, landmarks: landmarksOut.length, streetsNamed: streets.size,
  dedupe: { recordsBefore: before, autoMerged: dd.merges.length, candidatesForReview: dd.candidates.length, byClass: dupByClass },
  invalid: invalid.length, invalidByReason: count(invalid, (i) => i.reason.split(":")[0]), skipped: Object.values(skipped).reduce((a, b) => a + b, 0),
  skippedTop: Object.fromEntries(Object.entries(skipped).sort((a, b) => b[1] - a[1]).slice(0, 15)),
};
const repPath = logFile("build-report.json");
let prev = null;
if (existsSync(repPath)) { prev = read(repPath); copyFileSync(repPath, logFile("build-report.prev.json")); }
writeFileSync(repPath, JSON.stringify(report, null, 2));

console.log(`\nWrote ${join(OUT_DIR, "town.json")}: ${records.length} places (${report.named} with real names), ${nagarsOut.length} nagars, ${landmarksOut.length} landmarks, ${report.streetsNamed} named streets`);
console.log(`Sources: ${JSON.stringify(report.bySource)}   Auto-merged duplicates: ${dd.merges.length}   Review candidates: ${dd.candidates.length}   Invalid: ${invalid.length}   Skipped (unmapped/unnamed): ${report.skipped}`);
console.table(report.byGroup);
if (prev) console.log(`Compared with previous build: ${prev.records} -> ${records.length} places (${records.length - prev.records >= 0 ? "+" : ""}${records.length - prev.records}).`);
if (report.osmMissingJobs.length) console.warn(`Note: ${report.osmMissingJobs.length} OSM download job(s) were missing last time (${report.osmMissingJobs.join(", ")}). Counts are incomplete until npm run data:osm succeeds.`);
console.log(`Logs: ${LOG_DIR}/ (build-report.json, build-duplicates.json, build-invalid.jsonl, build-skipped.jsonl, build-imported.jsonl)`);
