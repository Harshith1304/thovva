import { distance, normalize } from "./geo";
import type { Place } from "@/types";

export type DuplicatePair = { a: Place; b: Place; meters: number; score: number };

function similarity(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.85;
  const ta = new Set(na.split(" ").filter((t) => t.length > 1));
  const tb = new Set(nb.split(" ").filter((t) => t.length > 1));
  if (!ta.size || !tb.size) return 0;
  let shared = 0;
  ta.forEach((t) => { if (tb.has(t)) shared++; });
  return (2 * shared) / (ta.size + tb.size);
}

/** Finds likely duplicate places within 120m with overlapping names for admin review. */
export function findDuplicates(places: Place[], maxMeters = 120): DuplicatePair[] {
  const active = places.filter((p) => p.placeStatus !== "duplicate");
  const pairs: DuplicatePair[] = [];
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i], b = active[j];
      if (Math.abs(a.lat - b.lat) > 0.0014 || Math.abs(a.lng - b.lng) > 0.0014) continue;
      const m = distance(a, b);
      if (m > maxMeters) continue;
      const sim = similarity(a.name, b.name);
      if (sim >= 0.45 || (a.cat === b.cat && m <= 20)) {
        pairs.push({ a, b, meters: Math.round(m), score: +(sim + (m < 25 ? 0.25 : 0)).toFixed(2) });
      }
    }
  }
  return pairs.sort((x, y) => y.score - x.score || x.meters - y.meters).slice(0, 60);
}
