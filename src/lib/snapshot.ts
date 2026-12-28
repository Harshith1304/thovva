export type SnapshotInput = {
  name: string; te?: string; category: string; nagar?: string; landmarkLine?: string; address?: string; hours?: string;
  lat: number; lng: number; url: string;
};

const INK = "#171c3d", MUTED = "#565d79", THREAD = "#b3232f", INDIGO = "#1f2a6b", COTTON = "#f3f5f8";
const SERIF = '"Young Serif", "Noto Sans Telugu Variable", Georgia, serif';
const SANS = '"Hanken Grotesk Variable", "Noto Sans Telugu Variable", system-ui, sans-serif';
const Z = 16, T = 256;

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(/\s+/); const lines: string[] = []; let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxW && cur) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, "…"); }
  return lines;
}

function loadTile(x: number, y: number): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = `https://tile.openstreetmap.org/${Z}/${x}/${y}.png`;
    setTimeout(() => res(null), 8000);
  });
}

export async function makeSnapshot(d: SnapshotInput): Promise<Blob> {
  try { await Promise.all([document.fonts.load(`48px "Young Serif"`), document.fonts.load(`600 30px "Hanken Grotesk Variable"`), document.fonts.load(`30px "Noto Sans Telugu Variable"`)]); } catch { /* fall back to system fonts */ }

  const W = 1080, H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = INDIGO; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = THREAD; ctx.fillRect(56, 56, 10, H - 112);
  ctx.fillStyle = COTTON; ctx.fillRect(96, 56, W - 152, H - 112);
  const X = 144, CW = W - 152 - 96;
  let y = 130;

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = MUTED; ctx.font = `500 32px ${SANS}`;
  ctx.fillText(`${d.category}${d.nagar ? `, ${d.nagar}` : ""}`, X, y); y += 30;

  ctx.fillStyle = INK; ctx.font = `68px ${SERIF}`;
  for (const l of wrap(ctx, d.name, CW, 3)) { y += 76; ctx.fillText(l, X, y); }
  if (d.te) { ctx.fillStyle = MUTED; ctx.font = `600 40px ${SANS}`; y += 58; ctx.fillText(d.te, X, y); }
  if (d.landmarkLine) { ctx.fillStyle = THREAD; ctx.font = `600 32px ${SANS}`; for (const l of wrap(ctx, d.landmarkLine, CW, 2)) { y += 50; ctx.fillText(l, X, y); } }
  y += 36;

  // map
  const MH = 470;
  const n = 2 ** Z, rad = Math.PI / 180;
  const px = ((d.lng + 180) / 360) * n;
  const py = ((1 - Math.log(Math.tan(d.lat * rad) + 1 / Math.cos(d.lat * rad)) / Math.PI) / 2) * n;
  const cx = Math.floor(px), cy = Math.floor(py);
  const jobs: Promise<{ img: HTMLImageElement | null; tx: number; ty: number }>[] = [];
  for (let tx = cx - 2; tx <= cx + 2; tx++) for (let ty = cy - 2; ty <= cy + 2; ty++) jobs.push(loadTile(tx, ty).then((img) => ({ img, tx, ty })));
  const tiles = await Promise.all(jobs);
  ctx.save();
  ctx.beginPath(); ctx.rect(X, y, CW, MH); ctx.clip();
  ctx.fillStyle = "#dfe3ec"; ctx.fillRect(X, y, CW, MH);
  for (const t of tiles) if (t.img) ctx.drawImage(t.img, X + CW / 2 + (t.tx - px) * T, y + MH / 2 + (t.ty - py) * T, T, T);
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.strokeRect(X, y, CW, MH);
  const mx = X + CW / 2, my = y + MH / 2;
  ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(mx, my + 20, 16, 6, 0, 0, 7); ctx.fill();
  ctx.fillStyle = THREAD; ctx.strokeStyle = "#fff"; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(mx, my - 22, 22, 0, 7); ctx.moveTo(mx - 15, my - 10); ctx.lineTo(mx, my + 18); ctx.lineTo(mx + 15, my - 10); ctx.closePath(); ctx.stroke(); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(mx, my - 22, 8, 0, 7); ctx.fill();
  ctx.font = `20px ${SANS}`; ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.fillRect(X + CW - 250, y + MH - 28, 250, 28);
  ctx.fillStyle = MUTED; ctx.fillText("© OpenStreetMap contributors", X + CW - 242, y + MH - 8);
  if (!tiles.some((t) => t.img)) { ctx.fillStyle = MUTED; ctx.font = `28px ${SANS}`; ctx.fillText("Map tiles could not load", X + 24, y + 48); }
  y += MH + 52;

  ctx.fillStyle = INK; ctx.font = `34px ${SANS}`;
  if (d.address) for (const l of wrap(ctx, d.address, CW, 2)) { ctx.fillText(l, X, y); y += 46; }
  ctx.fillStyle = MUTED; ctx.font = `30px ${SANS}`;
  if (d.hours) for (const l of wrap(ctx, `Hours: ${d.hours}`, CW, 2)) { ctx.fillText(l, X, y); y += 42; }
  ctx.fillText(`${d.lat.toFixed(5)}, ${d.lng.toFixed(5)}`, X, y);

  const fy = H - 56 - 130;
  ctx.fillStyle = INK; ctx.fillRect(X, fy, CW, 3);
  ctx.fillStyle = INDIGO; ctx.font = `46px ${SERIF}`; ctx.fillText("Thovva", X, fy + 62);
  const w = ctx.measureText("Thovva ").width;
  ctx.fillStyle = THREAD; ctx.font = `700 34px ${SANS}`; ctx.fillText("తొవ్వ", X + w, fy + 60);
  ctx.fillStyle = MUTED; ctx.font = `26px ${SANS}`; ctx.fillText(d.url.replace(/^https?:\/\//, ""), X, fy + 104);

  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/png"));
}
