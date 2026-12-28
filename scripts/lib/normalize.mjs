const GENERIC = new Set(["hotel", "hotels", "restaurant", "shop", "store", "stores", "centre", "center", "and", "the", "pvt", "ltd", "private", "limited", "co", "company", "enterprises", "traders", "agencies", "sons", "brothers", "bros"]);
export const isTelugu = (s = "") => /[\u0C00-\u0C7F]/.test(s);

/** Lowercase, strip punctuation, keep Telugu, unify sri/shri/sree. */
export function normalizeName(s) {
  if (!s) return "";
  return s.normalize("NFKC").toLowerCase()
    .replace(/&/g, " and ").replace(/['’`.]/g, "")
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, " ")
    .replace(/\b(shree|shri|sree|sri)\b/g, "sri")
    .replace(/\s+/g, " ").trim();
}

/** Collapses common Indian-English transliteration variants (venkateswara/venkateshwara, laxmi/lakshmi, tiffin/tiffins). Latin only. */
export function phonetic(s) {
  return normalizeName(s).split(" ").map((w) => {
    if (isTelugu(w)) return w;
    let x = w.replace(/ksh|x/g, "ks").replace(/sh|ś|ṣ/g, "s").replace(/ee/g, "i").replace(/oo/g, "u").replace(/aa/g, "a")
      .replace(/th/g, "t").replace(/dh/g, "d").replace(/kh/g, "k").replace(/bh/g, "b").replace(/gh/g, "g").replace(/ph/g, "f")
      .replace(/w/g, "v").replace(/z/g, "j").replace(/y$/, "i").replace(/(.)\1+/g, "$1");
    if (x.length > 3 && x.endsWith("s")) x = x.slice(0, -1);
    return x;
  }).join(" ");
}

function jaro(a, b) {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = new Array(a.length).fill(false), bm = new Array(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - range); j <= Math.min(b.length - 1, i + range); j++) {
      if (!bm[j] && a[i] === b[j]) { am[i] = bm[j] = true; m++; break; }
    }
  }
  if (!m) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < a.length; i++) { if (am[i]) { while (!bm[k]) k++; if (a[i] !== b[k]) t++; k++; } }
  return (m / a.length + m / b.length + (m - t / 2) / m) / 3;
}
export function jaroWinkler(a, b) {
  const j = jaro(a, b);
  let p = 0;
  while (p < 4 && a[p] && a[p] === b[p]) p++;
  return j + p * 0.1 * (1 - j);
}

const core = (s) => { const t = s.split(" ").filter((w) => !GENERIC.has(w)); return t.length ? t : s.split(" "); };

/** 0..1 similarity between two business names (English and/or Telugu). */
export function nameSimilarity(a, b) {
  const names = (r) => [r.name, r.te].filter(Boolean);
  let best = 0;
  for (const x of names(a)) for (const y of names(b)) {
    if (isTelugu(x) !== isTelugu(y)) continue; // never compare across scripts
    const px = phonetic(x), py = phonetic(y);
    if (!px || !py) continue;
    if (px === py) { best = 1; continue; }
    const ta = core(px), tb = core(py);
    const sa = new Set(ta), sb = new Set(tb);
    const inter = [...sa].filter((t) => sb.has(t)).length;
    const tokenSet = inter / Math.min(sa.size, sb.size) * (inter / Math.max(sa.size, sb.size)) ** 0.5;
    best = Math.max(best, jaroWinkler(ta.join(" "), tb.join(" ")), tokenSet);
  }
  return Math.min(1, best);
}
