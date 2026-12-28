// Downloads Sircilla data from OpenStreetMap (Overpass API).
//   core mode     (default): the town's administrative boundary if OSM has one, else a core bounding box.
//   expanded mode: a wider box split into a grid of cells, so each request stays small.
// Every (group x cell) request is a "job". Finished jobs are cached on disk, so a rerun only retries what is missing or stale.
//
//   npm run data:osm
//   set THOVVA_COVERAGE=expanded & npm run data:osm        (PowerShell: $env:THOVVA_COVERAGE="expanded"; npm run data:osm)
//   node scripts/import-osm.mjs --force                      ignore the cache
//   node scripts/import-osm.mjs --max-age=7                  refetch jobs older than 7 days
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const CFG = JSON.parse(readFileSync(new URL("./coverage.json", import.meta.url), "utf8"));
const args = process.argv.slice(2);
const FORCE = args.includes("--force");
const MAX_AGE_DAYS = Number((args.find((a) => a.startsWith("--max-age=")) || "").split("=")[1] || CFG.max_age_days);
const MODE = process.env.THOVVA_COVERAGE || CFG.mode;
const CACHE_DIR = process.env.THOVVA_CACHE_DIR || "scripts/.cache";
const LOG_DIR = process.env.THOVVA_LOG_DIR || "scripts/logs";
const ENDPOINTS = process.env.THOVVA_OVERPASS ? process.env.THOVVA_OVERPASS.split(",") : CFG.endpoints;
const MIN_INTERVAL = Number(process.env.THOVVA_MIN_INTERVAL_MS ?? CFG.min_interval_ms);
const BACKOFF_BASE = Number(process.env.THOVVA_BACKOFF_MS || 2000);
for (const d of [join(CACHE_DIR, "osm"), LOG_DIR]) mkdirSync(d, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const log = (file, obj) => appendFileSync(join(LOG_DIR, file), JSON.stringify({ t: now(), ...obj }) + "\n");
const host = (u) => { try { return new URL(u).host; } catch { return u; } };

// ---- what to download -----------------------------------------------------------------------
const am = (...v) => v.map((x) => `nwr["amenity"="${x}"]`);
const sh = (...v) => v.map((x) => `nwr["shop"="${x}"]`);
const GROUPS = {
  government: ['nwr["office"="government"]', 'nwr["government"]', ...am("townhall", "courthouse", "police", "post_office", "public_building", "fire_station", "social_facility")],
  offices: ['nwr["office"]'],
  banks: am("bank", "atm"),
  health: [...am("hospital", "clinic", "doctors", "dentist", "pharmacy", "veterinary"), 'nwr["healthcare"]', ...sh("optician", "chemist", "medical_supply")],
  food: [...am("restaurant", "fast_food", "cafe", "bar", "pub", "ice_cream", "food_court"), ...sh("bakery", "confectionery", "sweets", "alcohol", "wine", "tea", "coffee")],
  shops: ['nwr["shop"]'],
  crafts: ['nwr["craft"]'],
  schools: am("school", "kindergarten"),
  colleges: am("college", "university", "library", "driving_school", "training", "language_school", "music_school", "dancing_school", "prep_school", "research_institute"),
  vehicles: [...am("fuel", "charging_station", "car_rental", "car_wash", "taxi", "parking"), 'nwr["amenity"="bus_station"]'],
  transport: ['node["highway"="bus_stop"]', 'nwr["public_transport"="station"]', 'nwr["railway"~"^(station|halt|stop)$"]'],
  lodging: ['nwr["tourism"~"^(hotel|guest_house|motel|hostel|apartment)$"]'],
  worship: am("place_of_worship"),
  leisure: ['nwr["leisure"]', ...am("cinema", "community_centre", "events_venue", "marketplace")],
  heritage: ['nwr["tourism"~"^(attraction|museum|viewpoint)$"]', 'nwr["historic"]', 'nwr["man_made"~"^(tower|water_tower)$"]', 'nwr["waterway"="dam"]', 'nwr["junction"]["name"]', 'node["highway"="traffic_signals"]["name"]', 'nwr["place"="square"]'],
  buildings: ['nwr["building"~"^(temple|church|cathedral|mosque|school|kindergarten|college|university|hospital|train_station|civic|government)$"]["name"]'],
  nagars: ['nwr["place"~"^(suburb|neighbourhood|quarter|hamlet|locality|city_block|village|isolated_dwelling)$"]'],
  streets: ['way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|service)$"]["name"]'],
};

// ---- rate limiting, retries -----------------------------------------------------------------
let nextSlot = 0;
async function rateLimit() { const t = Math.max(Date.now(), nextSlot); nextSlot = t + MIN_INTERVAL; await sleep(t - Date.now()); }
const badUntil = new Map();
const usable = () => ENDPOINTS.filter((u) => (badUntil.get(u) ?? 0) < Date.now());

async function overpass(query, job) {
  let lastErr;
  for (let attempt = 0; attempt < CFG.max_attempts; attempt++) {
    const eps = usable();
    if (!eps.length) { await sleep(BACKOFF_BASE * 2 ** attempt); badUntil.clear(); continue; }
    const url = eps[attempt % eps.length];
    await rateLimit();
    const t0 = Date.now();
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": "thovva-sircilla-guide/0.3 (personal project)" },
        body: "data=" + encodeURIComponent(query),
        signal: AbortSignal.timeout(CFG.timeout_ms),
      });
      const text = await res.text();
      if (!res.ok || text.trimStart().startsWith("<")) {
        if (/open64|No such file/.test(text)) badUntil.set(url, Date.now() + 10 * 60_000);
        throw new Error(`HTTP ${res.status} ${text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 100)}`);
      }
      const json = JSON.parse(text);
      if (json.remark && /error|timed out|out of memory|too many requests/i.test(json.remark)) throw new Error(`Overpass remark: ${json.remark.slice(0, 100)}`);
      log("osm-success.jsonl", { job, endpoint: host(url), elements: json.elements?.length ?? 0, ms: Date.now() - t0 });
      return json;
    } catch (e) {
      lastErr = e;
      log("osm-failed.jsonl", { job, endpoint: host(url), attempt: attempt + 1, error: String(e.message || e) });
      console.warn(`  ${job}: ${host(url)} failed (${String(e.message || e).slice(0, 90)}), attempt ${attempt + 1}/${CFG.max_attempts}`);
      await sleep(BACKOFF_BASE * 2 ** attempt + Math.random() * 500);
    }
  }
  throw lastErr;
}

// ---- boundary ----------------------------------------------------------------------------------
async function findBoundary() {
  const file = join(CACHE_DIR, "boundary.json");
  if (existsSync(file) && !FORCE) { const b = JSON.parse(readFileSync(file, "utf8")); if (Date.now() - Date.parse(b.at) < MAX_AGE_DAYS * 864e5) return b; }
  const { lat, lng } = CFG.center;
  const q = `[out:json][timeout:60];is_in(${lat},${lng})->.a;rel(pivot.a)["boundary"="administrative"];out tags bb;`;
  try {
    const json = await overpass(q, "boundary");
    const re = new RegExp(CFG.name_pattern, "i");
    const cands = (json.elements || []).filter((e) => e.bounds && re.test(`${e.tags?.name || ""} ${e.tags?.["name:en"] || ""} ${e.tags?.["name:te"] || ""}`))
      .map((e) => ({ id: e.id, name: e.tags.name, level: e.tags.admin_level, span: Math.max(e.bounds.maxlat - e.bounds.minlat, e.bounds.maxlon - e.bounds.minlon) }))
      .filter((c) => c.span <= CFG.max_boundary_span_deg).sort((a, b) => a.span - b.span);
    const b = { at: now(), found: cands[0] ?? null, candidates: cands, seen: (json.elements || []).map((e) => `${e.tags?.name} (level ${e.tags?.admin_level})`) };
    writeFileSync(file, JSON.stringify(b));
    return b;
  } catch (e) { console.warn("Boundary lookup failed:", e.message); return { found: null, candidates: [], seen: [] }; }
}

// ---- plan the jobs --------------------------------------------------------------------------------
function cells(bb, rows, cols) {
  const [s, w, n, e] = bb, out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const f = (x) => +x.toFixed(5);
    out.push([f(s + ((n - s) * r) / rows), f(w + ((e - w) * c) / cols), f(s + ((n - s) * (r + 1)) / rows), f(w + ((e - w) * (c + 1)) / cols)]);
  }
  return out;
}

let scope = [], areaId = null;
if (MODE === "expanded") {
  scope = cells(CFG.expanded_bbox, CFG.grid.rows, CFG.grid.cols).map((bb, i) => ({ id: `x${i}`, kind: "bbox", bb }));
  console.log(`Mode: expanded. ${scope.length} grid cells over ${CFG.expanded_bbox.join(",")}`);
} else {
  const b = await findBoundary();
  if (b.found) { areaId = 3600000000 + b.found.id; scope = [{ id: `area${b.found.id}`, kind: "area" }]; console.log(`Mode: core. Using OSM boundary "${b.found.name}" (relation ${b.found.id}, admin_level ${b.found.level}).`); }
  else {
    scope = [{ id: "core", kind: "bbox", bb: CFG.core_bbox }];
    console.warn(`Mode: core. No small Sircilla boundary found in OSM${b.seen?.length ? ` (saw: ${b.seen.join("; ")})` : ""}. Falling back to the core bounding box ${CFG.core_bbox.join(",")}.`);
  }
}

const jobs = [];
for (const sc of scope) for (const [group, filters] of Object.entries(GROUPS)) {
  const where = sc.kind === "area" ? "(area.a)" : `(${sc.bb.join(",")})`;
  const prefix = sc.kind === "area" ? `area(id:${areaId})->.a;` : "";
  jobs.push({ id: `${MODE}-${sc.id}-${group}`, group, query: `[out:json][timeout:60];${prefix}(${filters.map((f) => `${f}${where};`).join("")});out center tags;` });
}

const fileOf = (id) => join(CACHE_DIR, "osm", `${id}.json`);
const fresh = (id) => { if (FORCE || !existsSync(fileOf(id))) return false; try { return Date.now() - Date.parse(JSON.parse(readFileSync(fileOf(id), "utf8")).fetchedAt) < MAX_AGE_DAYS * 864e5; } catch { return false; } };
const todo = jobs.filter((j) => !fresh(j.id));
console.log(`${jobs.length} jobs, ${jobs.length - todo.length} cached and fresh, ${todo.length} to download (concurrency ${CFG.concurrency}).`);

let done = 0; const failed = [];
async function worker() {
  while (todo.length) {
    const j = todo.shift();
    try {
      const json = await overpass(j.query, j.id);
      writeFileSync(fileOf(j.id), JSON.stringify({ job: j.id, fetchedAt: now(), elements: json.elements || [] }));
      console.log(`  [${++done}/${done + todo.length + failed.length}] ${j.id}: ${(json.elements || []).length} elements`);
    } catch (e) { failed.push(j.id); console.error(`  FAILED ${j.id}: ${String(e.message).slice(0, 100)}`); }
  }
}
await Promise.all(Array.from({ length: CFG.concurrency }, worker));

// ---- combine this run's jobs into one raw file (dedup by type/id so overlapping cells never duplicate) ----
const merged = new Map(); let oldest = null;
for (const j of jobs) {
  if (!existsSync(fileOf(j.id))) continue;
  const c = JSON.parse(readFileSync(fileOf(j.id), "utf8"));
  if (!oldest || c.fetchedAt < oldest) oldest = c.fetchedAt;
  for (const e of c.elements) merged.set(`${e.type}/${e.id}`, { ...e, _job: j.group });
}
if (merged.size === 0) { console.error("Nothing downloaded. Try again later; see scripts/logs/osm-failed.jsonl."); process.exit(1); }
writeFileSync(join(CACHE_DIR, "osm-raw.json"), JSON.stringify({ meta: { mode: MODE, areaId, bbox: CFG.expanded_bbox, oldestJob: oldest, jobs: jobs.length, missing: failed, builtAt: now() }, elements: [...merged.values()] }));
console.log(`\nCombined ${merged.size} unique OSM elements into ${join(CACHE_DIR, "osm-raw.json")}`);
if (failed.length) { console.warn(`Missing ${failed.length} job(s): ${failed.join(", ")}. Run  npm run data:osm  again; finished jobs are kept.`); process.exitCode = 2; }
