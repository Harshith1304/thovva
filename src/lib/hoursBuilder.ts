export const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;
export type Window = { open: string; close: string };

/** Builds an OpenStreetMap opening_hours string, e.g. "Mo-Sa 08:00-21:00" or "Mo-Su 06:00-14:00,17:00-21:00". */
export function buildHours(mode: "unknown" | "24h" | "set", days: string[], w1: Window, w2: Window | null): string {
  if (mode === "unknown") return "";
  if (mode === "24h") return "24/7";
  if (!days.length || !w1.open || !w1.close) return "";
  const ordered = DAYS.filter((d) => days.includes(d));
  // collapse consecutive runs: Mo,Tu,We -> Mo-We
  const runs: string[] = [];
  let i = 0;
  while (i < ordered.length) {
    let j = i;
    while (j + 1 < ordered.length && DAYS.indexOf(ordered[j + 1]) === DAYS.indexOf(ordered[j]) + 1) j++;
    runs.push(j - i >= 2 ? `${ordered[i]}-${ordered[j]}` : ordered.slice(i, j + 1).join(","));
    i = j + 1;
  }
  const times = [w1, ...(w2 && w2.open && w2.close ? [w2] : [])].map((w) => `${w.open}-${w.close}`).join(",");
  return `${runs.join(",")} ${times}`;
}
