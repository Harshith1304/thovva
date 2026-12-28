// End-to-end pipeline test against a fake Overpass server. Run:  npm run data:test
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { startMock } from "./mock-overpass.mjs";

const run = (script, env) => new Promise((res) => {
  const p = spawn(process.execPath, [script], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("close", (code) => res({ code, out }));
});
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; console.log("  ok  " + msg); };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); passed++; console.log("  ok  " + msg); };

const tmp = mkdtempSync(join(tmpdir(), "thovva-test-"));
const dirs = { cache: join(tmp, "cache"), logs: join(tmp, "logs"), out: join(tmp, "out"), manual: join(tmp, "manual") };
mkdirSync(dirs.manual, { recursive: true });
writeFileSync(join(dirs.manual, "places.json"), JSON.stringify([{ name: "Balaji Tiffin Centre", cat: "tiffin", lat: 18.39002, lng: 78.81203, hours: "Mo-Su 06:00-11:00" }]));
writeFileSync(join(dirs.manual, "places.csv"), 'name,te,cat,lat,lng,nagar,hours,address,phone\n"Sai, Fish Centre",,fish,18.3875,78.8112,,,"Near bus stand",\nBad Row,,fish,notanumber,78.8,,,,\nNo Category,,nonsense,18.38,78.81,,,,\n');
writeFileSync(join(dirs.manual, "nagars.json"), "[]"); writeFileSync(join(dirs.manual, "landmarks.json"), "[]");
const env = (url, extra = {}) => ({ THOVVA_OVERPASS: url, THOVVA_CACHE_DIR: dirs.cache, THOVVA_LOG_DIR: dirs.logs, THOVVA_OUT_DIR: dirs.out, THOVVA_MANUAL_DIR: dirs.manual, THOVVA_BACKOFF_MS: "20", THOVVA_MIN_INTERVAL_MS: "0", ...extra });

try {
  console.log("\n[1] core mode with OSM boundary, first 2 attempts of every job fail (retry/backoff)");
  let m = await startMock({ failFirst: 2, boundary: true });
  let r = await run("scripts/import-osm.mjs", env(m.url));
  ok(r.code === 0, "import exits 0 after retries");
  ok(m.stats.failures >= 30, `retries happened (${m.stats.failures} injected failures survived)`);
  ok(/Using OSM boundary "Sircilla"/.test(r.out), "picked the town boundary, not the district");
  const raw = JSON.parse(readFileSync(join(dirs.cache, "osm-raw.json"), "utf8"));
  ok(raw.elements.length > 15, `combined raw file has ${raw.elements.length} unique elements`);
  ok(raw.elements.every((e) => e.id !== 107), "element outside the boundary was not downloaded");
  const reqs = m.stats.requests;
  r = await run("scripts/import-osm.mjs", env(m.url));
  ok(m.stats.requests === reqs && /0 to download/.test(r.out), "re-run downloads nothing (cache resume)");
  ok(existsSync(join(dirs.logs, "osm-failed.jsonl")) && existsSync(join(dirs.logs, "osm-success.jsonl")), "success and failure logs written");
  m.server.close();

  console.log("\n[2] build");
  // Overpass would never return these for our queries, so inject them to prove the validator rejects them.
  const rawPath = join(dirs.cache, "osm-raw.json");
  const injected = JSON.parse(readFileSync(rawPath, "utf8"));
  injected.elements.push({ type: "node", id: 107, lat: 18.2, lon: 78.2, tags: { amenity: "pharmacy", name: "Far Medicals" } }, { type: "node", id: 119, lat: 0, lon: 0, tags: { amenity: "pharmacy", name: "Null Island Medicals" } });
  writeFileSync(rawPath, JSON.stringify(injected));
  r = await run("scripts/build-data.mjs", env("x"));
  ok(r.code === 0, "build exits 0");
  const town = JSON.parse(readFileSync(join(dirs.out, "town.json"), "utf8"));
  const by = (id) => town.places.find((p) => p.id === id);
  const names = town.places.map((p) => p.name);
  const pharm = town.places.filter((p) => p.cat === "pharmacy");
  eq(pharm.length, 1, "node + building polygon of same pharmacy merged into one record");
  ok(pharm[0].sources.length === 2 && pharm[0].mergedFrom?.length === 1, "merged record keeps both source ids (provenance)");
  ok(pharm[0].website === "https://venkateswara-medicals.example", "website scheme normalised, not invented");
  ok(by("osm-relation-301")?.te?.startsWith("ప్రభుత్వ"), "relation handled, Telugu name kept");
  const tel = town.places.find((p) => p.name.includes("సాయి"));
  ok(tel && !tel.te && !tel.hours, "Telugu-only name shown once; invalid opening hours dropped (not invented)");
  ok(!by("osm-node-107") && !by("osm-node-119"), "outside-coverage and null-island coordinates rejected");
  const atms = town.places.filter((p) => p.cat === "bank");
  eq(atms.length, 2, "two unnamed ATMs 10 m apart are NOT auto-merged");
  const dup = JSON.parse(readFileSync(join(dirs.logs, "build-duplicates.json"), "utf8"));
  ok(dup.candidates.some((c) => ["osm-node-103", "osm-node-118"].includes(c.a) && c.cls === "possible"), "ATM pair flagged as possible duplicate for review");
  ok(dup.candidates.some((c) => /Hot Chips/.test(c.aName + c.bName)), "bakery and sweet shop next door flagged, not merged");
  ok(town.places.filter((p) => /Hot Chips/.test(p.name)).length === 2, "both Hot Chips records kept");
  const bal = town.places.filter((p) => p.cat === "tiffin" && /Balaji/.test(p.name));
  eq(bal.length, 1, "core mode: the same-name tiffin 3.8 km away is outside the town boundary, so not imported");
  const near = bal.find((p) => p.sources.some((s) => s.source === "manual"));
  ok(near && near.sources.some((s) => s.source === "osm") && near.verification === "admin-entered", "manual record merged with OSM duplicate, manual wins, provenance kept");
  ok(by("osm-node-112")?.nagarMethod === "source" && by("osm-node-112")?.nagar === "subhash-nagar", "nagar taken from addr:suburb tag (source-derived)");
  ok(by("osm-node-120")?.nagarMethod === "inferred-nearest", "nearest-nagar guess is labelled as inferred");
  ok(by("osm-node-117")?.cat === "legal" && by("osm-node-121")?.cat === "ev-charging" && by("osm-node-116")?.cat === "busstop", "new categories mapped (lawyer, EV charging, unnamed bus stop)");
  eq(town.landmarks.map((l) => l.name).sort(), ["Gandhi Chowk", "Netanna Vigraham"], "landmarks: chowk and memorial, but not 'Diagnostic Centre'");
  ok(!town.places.some((p) => p.name === "Mystery Shop") && !town.places.some((p) => p.cat === "hardware"), "unmapped tag and unnamed shop not imported");
  ok(JSON.parse(readFileSync(join(dirs.out, "streets.json"), "utf8")).some((s) => s.name === "Gandhi Road"), "named streets collected");
  ok(town.places.some((p) => p.name === "Sai, Fish Centre"), "CSV row with quoted comma parsed");
  const inv = readFileSync(join(dirs.logs, "build-invalid.jsonl"), "utf8");
  ok(/manual_bad_coordinates/.test(inv) && /manual_unknown_category/.test(inv) && /outside_coverage/.test(inv) && /bad_coordinates/.test(inv) && /invalid_opening_hours_dropped/.test(inv), "invalid records logged with reasons");
  ok(/shop=unknown_thing/.test(readFileSync(join(dirs.logs, "build-skipped.jsonl"), "utf8")), "skipped records logged with reasons");
  ok(town.places.every((p) => p.sources?.length && p.verification && p.updated), "every record has source, verification status and date");
  ok(!town.places.some((p) => p.verification === "community-verified"), "nothing auto-marked community-verified");
  const rep = JSON.parse(readFileSync(join(dirs.logs, "build-report.json"), "utf8"));
  console.log("  report:", JSON.stringify({ records: rep.records, named: rep.named, bySource: rep.bySource, dedupe: rep.dedupe, invalid: rep.invalid, skipped: rep.skipped }));

  console.log("\n[3] expanded mode: 3x3 grid, overlapping cells must not duplicate records");
  m = await startMock({ port: 18081, failFirst: 0, boundary: false });
  rmSync(dirs.cache, { recursive: true, force: true });
  r = await run("scripts/import-osm.mjs", env(m.url, { THOVVA_COVERAGE: "expanded" }));
  ok(r.code === 0 && /162 jobs/.test(r.out), "162 grid jobs completed (18 groups x 9 cells)");
  const raw2 = JSON.parse(readFileSync(join(dirs.cache, "osm-raw.json"), "utf8"));
  eq(new Set(raw2.elements.map((e) => `${e.type}/${e.id}`)).size, raw2.elements.length, "no duplicate OSM ids across grid cells");
  ok(raw2.elements.some((e) => e.id === 110), "far-away branch inside expanded box is included");
  r = await run("scripts/build-data.mjs", env("x"));
  const town2 = JSON.parse(readFileSync(join(dirs.out, "town.json"), "utf8"));
  eq(town2.places.filter((p) => p.cat === "tiffin" && /Balaji/.test(p.name)).length, 2, "expanded mode: same-name tiffin 3.8 km away kept as a separate branch");
  ok(JSON.parse(readFileSync(join(dirs.logs, "build-duplicates.json"), "utf8")).candidates.some((c) => c.cls === "branch"), "branch relationship recorded");
  m.server.close();

  console.log("\n[4] no town boundary in OSM -> falls back to core bounding box");
  m = await startMock({ port: 18082, boundary: false });
  rmSync(dirs.cache, { recursive: true, force: true });
  r = await run("scripts/import-osm.mjs", env(m.url));
  ok(/No small Sircilla boundary found/.test(r.out) && r.code === 0, "falls back to core bbox with a clear warning");
  m.server.close();
  console.log(`\nALL ${passed} CHECKS PASSED`);
} catch (e) { console.error("\nTEST FAILED:", e.message); process.exitCode = 1; }
finally { rmSync(tmp, { recursive: true, force: true }); process.exit(process.exitCode || 0); }
