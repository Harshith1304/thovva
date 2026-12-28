import { haversine } from "./geo.mjs";
import { nameSimilarity } from "./normalize.mjs";

/**
 * Pair classification. Only "exact" and "high" are ever merged automatically.
 * Records with generic (invented-from-category) names are never auto-merged.
 */
export function classifyPair(a, b) {
  const d = haversine(a, b);
  const sim = nameSimilarity(a, b);
  const sameCat = a.cat === b.cat, sameParent = a.parent === b.parent;
  const generic = a.generic || b.generic;
  let cls = "none";
  if (!generic && sameCat && d <= 8 && sim >= 0.99) cls = "exact";
  else if (!generic && sameCat && ((d <= 60 && sim >= 0.88) || (d <= 120 && sim >= 0.95))) cls = "high";
  else if (sameParent && ((d <= 150 && sim >= 0.7) || (d <= 400 && sim >= 0.9))) cls = "possible";
  else if (generic && sameCat && d <= 40) cls = "possible";
  else if (d <= 25 && sim < 0.6) cls = "same_building";
  else if (!generic && sim >= 0.92 && d > 400 && d <= 6000) cls = "branch";
  return { cls, distance: Math.round(d), similarity: +sim.toFixed(2) };
}

const PRIORITY = { manual: 3, community: 2, osm: 1 };
const rank = (r) => Math.max(0, ...r.sources.map((s) => PRIORITY[s.source] ?? 0));

export function mergeRecords(a, b) {
  const [p, s] = rank(b) > rank(a) ? [b, a] : [a, b];
  const out = { ...p };
  for (const k of ["te", "address", "phone", "website", "hours", "street", "ward", "nagar", "nagarMethod"]) if (out[k] == null && s[k] != null) out[k] = s[k];
  out.sources = [...p.sources, ...s.sources.filter((x) => !p.sources.some((y) => y.source === x.source && y.id === x.id))];
  out.mergedFrom = [...new Set([...(p.mergedFrom || []), p.id, ...(s.mergedFrom || []), s.id])].filter((x) => x !== out.id);
  return out;
}

export function dedupe(records) {
  const kept = [];
  const grid = new Map();
  const key = (lat, lng) => `${Math.floor(lat / 0.006)}:${Math.floor(lng / 0.006)}`;
  const put = (r, i) => { const k = key(r.lat, r.lng); (grid.get(k) ?? grid.set(k, []).get(k)).push(i); };
  const near = (r) => {
    const gx = Math.floor(r.lat / 0.006), gy = Math.floor(r.lng / 0.006), out = [];
    for (let x = gx - 1; x <= gx + 1; x++) for (let y = gy - 1; y <= gy + 1; y++) out.push(...(grid.get(`${x}:${y}`) ?? []));
    return out;
  };
  const merges = [], candidates = [];
  const ordered = [...records].sort((a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id));
  for (const r of ordered) {
    let target = -1;
    const found = [];
    for (const i of near(r)) {
      const c = classifyPair(kept[i], r);
      if (c.cls === "none") continue;
      if ((c.cls === "exact" || c.cls === "high") && target < 0) { target = i; merges.push({ class: c.cls, kept: kept[i].id, merged: r.id, name: kept[i].name, ...c }); }
      else if (c.cls !== "exact" && c.cls !== "high") found.push({ a: kept[i].id, b: r.id, aName: kept[i].name, bName: r.name, ...c });
    }
    if (target >= 0) { kept[target] = mergeRecords(kept[target], r); }
    else { kept.push(r); put(r, kept.length - 1); candidates.push(...found); }
  }
  // Same business name, same kind, far apart (> 400 m): probably a different branch. Recorded for information, never merged.
  const byName = new Map();
  for (const r of kept) { if (r.generic) continue; const k = r.cat; (byName.get(k) ?? byName.set(k, []).get(k)).push(r); }
  for (const group of byName.values()) for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
    const c = classifyPair(group[i], group[j]);
    if (c.distance > 400 && c.distance <= 6000) candidates.push({ a: group[i].id, b: group[j].id, aName: group[i].name, bName: group[j].name, ...c, cls: "branch" });
  }
  return { records: kept, merges, candidates };
}
