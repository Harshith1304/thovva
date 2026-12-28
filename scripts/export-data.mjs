// Exports places in CSV, JSON, GeoJSON and Excel, respecting each source's licence (scripts/providers/policy.json).
//   npm run data:export        ->  exports/thovva-places.{csv,json,geojson,xlsx} + ATTRIBUTION.txt
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";

const OUT = process.env.THOVVA_EXPORT_DIR || "exports";
const town = JSON.parse(readFileSync(join(process.env.THOVVA_OUT_DIR || "public/data", "town.json"), "utf8"));
const policy = JSON.parse(readFileSync(new URL("./providers/policy.json", import.meta.url), "utf8"));
const cats = JSON.parse(readFileSync("src/data/categories.json", "utf8"));
const kind = {}, group = {};
for (const p of cats.parents) { group[p.id] = p.name; for (const c of p.children) kind[c.id] = c.name; }
const nagar = Object.fromEntries(town.nagars.map((n) => [n.slug, n.name]));
mkdirSync(OUT, { recursive: true });

const allowed = [], withheld = [];
for (const p of town.places) (p.sources.every((s) => policy[s.source]?.export === true) ? allowed : withheld).push(p);

const rows = allowed.map((p) => ({
  id: p.id, name: p.name, name_te: p.te ?? null, group: group[p.parent], category: kind[p.cat], category_id: p.cat,
  latitude: p.lat, longitude: p.lng, address: p.address ?? null, locality: nagar[p.nagar] ?? null, locality_method: p.nagarMethod ?? null, street: p.street ?? null,
  phone: p.phone ?? null, website: p.website ?? null, opening_hours: p.hours ?? null,
  source: p.sources.map((s) => `${s.source}:${s.id}`).join("; "), licence: [...new Set(p.sources.map((s) => policy[s.source]?.licence))].join("; "),
  verification: p.verification, last_updated: p.updated,
}));
const cols = Object.keys(rows[0] ?? { id: 1 });
const esc = (v) => (v == null ? "" : /[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
writeFileSync(join(OUT, "thovva-places.csv"), "\ufeff" + [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\r\n"));
writeFileSync(join(OUT, "thovva-places.json"), JSON.stringify({ attribution: attribution(), places: rows }, null, 1));
writeFileSync(join(OUT, "thovva-places.geojson"), JSON.stringify({
  type: "FeatureCollection", attribution: attribution(),
  features: rows.map(({ latitude, longitude, ...props }) => ({ type: "Feature", geometry: { type: "Point", coordinates: [longitude, latitude] }, properties: props })),
}, null, 1));
const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet("Places");
ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.min(40, Math.max(12, c.length + 4)) }));
ws.addRows(rows); ws.getRow(1).font = { bold: true }; ws.views = [{ state: "frozen", ySplit: 1 }];
await wb.xlsx.writeFile(join(OUT, "thovva-places.xlsx"));

function attribution() {
  const used = [...new Set(allowed.flatMap((p) => p.sources.map((s) => s.source)))];
  return used.map((s) => `${policy[s].label} (${policy[s].licence})${policy[s].url ? " " + policy[s].url : ""}`);
}
const lines = ["Thovva export. Sources and licences:", ...attribution().map((a) => " - " + a)];
if (allowed.some((p) => p.sources.some((s) => s.source === "osm"))) lines.push("", "Contains information from OpenStreetMap, made available under the Open Database Licence (ODbL) 1.0. If you publish a derived database, ODbL requires you to credit OpenStreetMap contributors and share it under the same licence.");
if (withheld.length) lines.push("", `${withheld.length} record(s) were left out because a source's licence does not allow export.`);
writeFileSync(join(OUT, "ATTRIBUTION.txt"), lines.join("\n"));
console.log(`Exported ${rows.length} places to ${OUT}/ (csv, json, geojson, xlsx). Withheld by licence: ${withheld.length}.`);
