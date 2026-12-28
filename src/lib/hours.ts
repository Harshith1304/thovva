import OpeningHours from "opening_hours";

export type OpenState = { status: "open" | "closed" | "unknown"; label: string };

const IST_MS = 5.5 * 3600 * 1000;
/** A Date whose local fields read as Indian Standard Time, whatever timezone the browser or server is in. */
export function istNow(base = Date.now()): Date {
  const d = new Date(base + IST_MS);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
}

const cache = new Map<string, OpeningHours | null>();
function parse(h: string): OpeningHours | null {
  if (cache.has(h)) return cache.get(h)!;
  let oh: OpeningHours | null = null;
  try { oh = new OpeningHours(h); } catch { oh = null; }
  cache.set(h, oh);
  return oh;
}

function clock(d: Date, ref: Date): string {
  let h = d.getHours();
  const m = d.getMinutes();
  const ap = h >= 12 ? "pm" : "am";
  h = h % 12 || 12;
  const t = `${h}:${String(m).padStart(2, "0")} ${ap}`;
  if (d.toDateString() === ref.toDateString()) return t;
  const tomorrow = new Date(ref); tomorrow.setDate(ref.getDate() + 1);
  if (d.toDateString() === tomorrow.toDateString()) return `tomorrow ${t}`;
  return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]} ${t}`;
}

export function openState(hours?: string, now: Date = istNow()): OpenState {
  if (!hours) return { status: "unknown", label: "Hours not listed" };
  const oh = parse(hours);
  if (!oh) return { status: "unknown", label: "Hours not readable" };
  try {
    if (oh.getUnknown(now)) return { status: "unknown", label: "Hours vary, call ahead" };
    const open = oh.getState(now);
    const next = oh.getNextChange(now);
    if (open) return { status: "open", label: next ? `Open, closes ${clock(next, now)}` : "Open 24 hours" };
    return { status: "closed", label: next ? `Closed, opens ${clock(next, now)}` : "Closed" };
  } catch {
    return { status: "unknown", label: "Hours not readable" };
  }
}
