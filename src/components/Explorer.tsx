"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useCallback } from "react";
import { useTown } from "@/lib/usePlaces";
import { CHILDREN, PARENTS, childById, parentById } from "@/lib/categories";
import { distance, formatDistance, normalize } from "@/lib/geo";
import { openState, istNow } from "@/lib/hours";
import OpenBadge from "./OpenBadge";
import type { LatLng, Place } from "@/types";
import type { Pin } from "./MapView";

const MapView = dynamic(() => import("./MapView"), { ssr: false, loading: () => <div className="map" /> });
const PAGE = 60;

export default function Explorer() {
  const town = useTown();
  const router = useRouter();
  const sp = useSearchParams();
  const q = sp.get("q") ?? "", cat = sp.get("cat") ?? "", nagar = sp.get("nagar") ?? "", ref = sp.get("ref") ?? "";
  const open = sp.get("open") === "1", near = sp.get("near") === "1", group = sp.get("group") === "1";
  const [me, setMe] = useState<LatLng | null>(null);
  const [geoMsg, setGeoMsg] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [showMap, setShowMap] = useState(false);

  const set = useCallback((patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); }
    setLimit(PAGE);
    router.replace(`/search?${n.toString()}`, { scroll: false });
  }, [sp, router]);

  const locate = useCallback(() => {
    if (!navigator.geolocation) { setGeoMsg("This browser cannot share location."); return; }
    setGeoMsg("Finding you");
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe({ lat: p.coords.latitude, lng: p.coords.longitude }); setGeoMsg(""); },
      () => { setGeoMsg("Location is blocked. Allow it in your browser settings to sort by distance."); set({ near: null }); },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }, [set]);

  const landmark = town?.landmarks.find((l) => l.id === ref);
  const origin: LatLng | null = landmark ?? (near ? me : null);

  const { rows, hiddenUnknown, total } = useMemo(() => {
    if (!town) return { rows: [] as (Place & { d?: number })[], hiddenUnknown: 0, total: 0 };
    const tokens = normalize(q).split(" ").filter(Boolean);
    const nagarName = new Map(town.nagars.map((n) => [n.slug, normalize(`${n.name} ${n.te ?? ""}`)]));
    const now = istNow();
    let hidden = 0;
    let list = town.places.filter((p) => {
      if (cat && p.cat !== cat && p.parent !== cat) return false;
      if (nagar && p.nagar !== nagar) return false;
      if (tokens.length) {
        const c = childById(p.cat);
        const hay = normalize(`${p.name} ${p.te ?? ""} ${c?.name ?? ""} ${c?.te ?? ""} ${(c?.aka ?? []).join(" ")} ${p.address ?? ""} ${nagarName.get(p.nagar ?? "") ?? ""}`);
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      if (open) {
        const s = openState(p.hours, now).status;
        if (s === "unknown") { hidden++; return false; }
        if (s !== "open") return false;
      }
      return true;
    }) as (Place & { d?: number })[];
    const total = list.length;
    if (origin) { list = list.map((p) => ({ ...p, d: distance(origin, p) })).sort((a, b) => a.d! - b.d!); }
    return { rows: list, hiddenUnknown: hidden, total };
  }, [town, q, cat, nagar, open, origin]);

  const shown = rows.slice(0, limit);
  const nagarOf = (slug?: string) => town?.nagars.find((n) => n.slug === slug)?.name;

  const groups = useMemo(() => {
    if (!group) return null;
    const m = new Map<string, typeof shown>();
    for (const p of shown) { const k = nagarOf(p.nagar) ?? "Nagar not set"; m.set(k, [...(m.get(k) ?? []), p]); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, shown, town]);

  const pins: Pin[] = useMemo(() => {
    const p: Pin[] = shown.slice(0, 120).map((x) => ({ id: x.id, lat: x.lat, lng: x.lng, label: x.name, href: `/p/${x.id}` }));
    if (me) p.push({ id: "me", lat: me.lat, lng: me.lng, label: "You are here", kind: "me" });
    if (landmark) p.push({ id: landmark.id, lat: landmark.lat, lng: landmark.lng, label: landmark.name, kind: "landmark" });
    return p;
  }, [shown, me, landmark]);

  const heading = cat ? (childById(cat)?.name ?? parentById(cat)?.name ?? "Places") : "Explore Sircilla";

  const Row = ({ p }: { p: Place & { d?: number } }) => (
    <Link href={`/p/${p.id}`} className="row">
      <div>
        <div className="row-name">{p.name}{p.te ? <span className="te muted" lang="te">{"  "}{p.te}</span> : null}</div>
        <div className="row-meta"><span>{childById(p.cat)?.name}</span>{nagarOf(p.nagar) && <span>{nagarOf(p.nagar)}</span>}{p.sample && <span>Sample entry</span>}</div>
      </div>
      <div className="row-side">{p.d != null && <div>{formatDistance(p.d)}</div>}<OpenBadge hours={p.hours} /></div>
    </Link>
  );

  return (
    <div className="explorer">
      <div>
        <h1 className="section-title" style={{ fontSize: "2rem" }}>{heading}</h1>
        <div className="controls">
          <div className="line">
            <label className="sr" htmlFor="q">Search</label>
            <input id="q" className="input grow" defaultValue={q} key={q} placeholder="Search a shop, kind of place or nagar" onKeyDown={(e) => { if (e.key === "Enter") set({ q: (e.target as HTMLInputElement).value.trim() || null }); }} onBlur={(e) => { if (e.target.value.trim() !== q) set({ q: e.target.value.trim() || null }); }} />
          </div>
          <div className="line">
            <label className="sr" htmlFor="cat">Kind of place</label>
            <select id="cat" className="input" value={cat} onChange={(e) => set({ cat: e.target.value || null })}>
              <option value="">All kinds</option>
              {PARENTS.map((p) => (
                <optgroup key={p.id} label={p.name}>
                  <option value={p.id}>All of {p.name.toLowerCase()}</option>
                  {p.children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </optgroup>
              ))}
            </select>
            <label className="sr" htmlFor="ng">Nagar</label>
            <select id="ng" className="input" value={nagar} onChange={(e) => set({ nagar: e.target.value || null })}>
              <option value="">Every nagar</option>
              {town?.nagars.map((n) => <option key={n.slug} value={n.slug}>{n.name}</option>)}
            </select>
          </div>
          <div className="line">
            <label className="toggle"><input type="checkbox" checked={open} onChange={(e) => set({ open: e.target.checked ? "1" : null })} />Open now</label>
            <label className="toggle"><input type="checkbox" checked={near} onChange={(e) => { set({ near: e.target.checked ? "1" : null, ref: null }); if (e.target.checked && !me) locate(); }} />Nearest first</label>
            <label className="toggle"><input type="checkbox" checked={group} onChange={(e) => set({ group: e.target.checked ? "1" : null })} />Group by nagar</label>
            <button className="toggle map-toggle" onClick={() => setShowMap((s) => !s)}>{showMap ? "Hide map" : "Show map"}</button>
          </div>
          {landmark && <p className="msg">Sorted by distance from {landmark.name}. <button className="icon-btn" onClick={() => set({ ref: null })}>Clear</button></p>}
          {geoMsg && <p className="msg">{geoMsg}</p>}
        </div>

        <p className="count" aria-live="polite">{town ? `${total} ${total === 1 ? "place" : "places"}` : "Loading places"}{open && hiddenUnknown ? `. ${hiddenUnknown} more have no hours listed.` : ""}</p>

        {groups ? groups.map(([name, list]) => (<section key={name}><h2 className="group-title">{name}</h2>{list.map((p) => <Row key={p.id} p={p} />)}</section>)) : shown.map((p) => <Row key={p.id} p={p} />)}

        {town && rows.length === 0 && (
          <div className="msg" style={{ marginTop: "1rem" }}>
            Nothing matches. Try fewer words, switch off Open now, or <Link href="/add">add this place</Link> if you know it.
          </div>
        )}
        {rows.length > limit && <div className="actions"><button className="btn quiet" onClick={() => setLimit((l) => l + PAGE)}>Show {Math.min(PAGE, rows.length - limit)} more</button></div>}
      </div>

      <div className={`mapcol${showMap ? "" : " hidden-sm"}`}>
        {town && <MapView center={origin ?? town.center} zoom={14} pins={pins} fitPins={pins.length > 1} tall ariaLabel="Map of results" />}
      </div>
    </div>
  );
}
