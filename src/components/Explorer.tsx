"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useCallback } from "react";
import { useTown } from "@/lib/usePlaces";
import { PARENTS, childById, parentById } from "@/lib/categories";
import { distance, formatDistance, normalize } from "@/lib/geo";
import { openState, istNow } from "@/lib/hours";
import OpenBadge from "./OpenBadge";
import { CategoryIcon, IconCheckCircle, IconList, IconMap, IconSearch, IconX } from "./Icons";
import type { LatLng, Place } from "@/types";
import type { Pin } from "./MapView";

const MapView = dynamic(() => import("./MapView"), { ssr: false, loading: () => <div className="map-shell"><div className="map tall" /></div> });
const PAGE = 60;

export default function Explorer() {
  const town = useTown();
  const router = useRouter();
  const sp = useSearchParams();
  const q = sp.get("q") ?? "", cat = sp.get("cat") ?? "", nagar = sp.get("nagar") ?? "", ref = sp.get("ref") ?? "";
  const open = sp.get("open") === "1", near = sp.get("near") === "1", group = sp.get("group") === "1";
  const showClosed = sp.get("closed") === "1";
  const [me, setMe] = useState<LatLng | null>(null);
  const [geoMsg, setGeoMsg] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [showMap, setShowMap] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  const set = useCallback((patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); }
    setLimit(PAGE);
    router.replace(`/search?${n.toString()}`, { scroll: false });
  }, [sp, router]);

  const locate = useCallback(() => {
    if (!navigator.geolocation) { setGeoMsg("This browser cannot share location."); return; }
    setGeoMsg("Finding your location...");
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe({ lat: p.coords.latitude, lng: p.coords.longitude }); setGeoMsg(""); },
      () => { setGeoMsg("Location is blocked. Allow it in browser settings to sort by distance."); set({ near: null }); },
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
      if (p.placeStatus === "duplicate") return false;
      if (!showClosed && p.placeStatus === "closed") return false;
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
  }, [town, q, cat, nagar, open, origin, showClosed]);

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
    const p: Pin[] = shown.slice(0, 150).map((x) => ({
      id: x.id,
      lat: x.lat,
      lng: x.lng,
      label: x.name,
      sub: [childById(x.cat)?.name, nagarOf(x.nagar)].filter(Boolean).join(" · "),
      href: `/p/${x.id}`,
    }));
    if (me) p.push({ id: "me", lat: me.lat, lng: me.lng, label: "You are here", kind: "me" });
    if (landmark) p.push({ id: landmark.id, lat: landmark.lat, lng: landmark.lng, label: landmark.name, kind: "landmark" });
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, me, landmark, town]);

  const heading = cat ? (childById(cat)?.name ?? parentById(cat)?.name ?? "Places") : "Explore Sircilla";
  const hasFilters = Boolean(q || cat || nagar || ref || open || near || group || showClosed);

  const Card = ({ p }: { p: Place & { d?: number } }) => {
    const isClosed = p.placeStatus === "closed" || p.placeStatus === "temp_closed";
    return (
      <Link
        href={`/p/${p.id}`}
        className={`place-card${activeId === p.id ? " is-active" : ""}${isClosed ? " is-closed" : ""}`}
        onMouseEnter={() => setActiveId(p.id)}
        onMouseLeave={() => setActiveId(null)}
      >
        <span className="place-card-icon"><CategoryIcon parentId={p.parent} size={18} /></span>
        <div style={{ minWidth: 0 }}>
          <div className="row-name">
            {p.name}
            {p.te && <span className="te row-te" lang="te">{p.te}</span>}
          </div>
          <div className="row-meta">
            <span>{childById(p.cat)?.name}</span>
            {nagarOf(p.nagar) && <span>· {nagarOf(p.nagar)}</span>}
            {p.placeStatus === "closed" && <span className="tag danger">Permanently closed</span>}
            {p.placeStatus === "temp_closed" && <span className="tag warn">Temporarily closed</span>}
            {p.source === "community" && <span className="tag community">Community</span>}
            {Boolean(p.confirmedCount) && (
              <span className="tag verified"><IconCheckCircle size={12} /> Verified ({p.confirmedCount})</span>
            )}
          </div>
          {p.address && <div className="row-addr">{p.address}</div>}
        </div>
        <div className="row-side">
          {p.d != null && <span className="dist-pill">{formatDistance(p.d)}</span>}
          {!isClosed && <OpenBadge hours={p.hours} />}
        </div>
      </Link>
    );
  };

  return (
    <div className="explorer-head">
      <div className="section-head" style={{ marginBottom: "0.4rem" }}>
        <div>
          <h1 className="section-title" style={{ fontSize: "clamp(1.7rem, 3.2vw, 2.2rem)" }}>{heading}</h1>
          <p className="section-sub">
            {town ? `${total} ${total === 1 ? "place" : "places"}` : "Loading places..."}
            {open && hiddenUnknown ? ` · ${hiddenUnknown} hidden (no hours listed)` : ""}
          </p>
        </div>
        {hasFilters && (
          <button className="btn quiet sm" onClick={() => router.replace("/search")}>
            <IconX size={14} /> Clear filters
          </button>
        )}
      </div>

      <div className="map-toggle-bar">
        <button className={`tab${!showMap ? " active" : ""}`} onClick={() => setShowMap(false)}><IconList size={15} /> List ({total})</button>
        <button className={`tab${showMap ? " active" : ""}`} onClick={() => setShowMap(true)}><IconMap size={15} /> Map</button>
      </div>

      <div className="explorer">
        <div className={showMap ? "mapcol hidden-sm" : ""}>
          <div className="filter-bar">
            <div className="filter-line">
              <div style={{ position: "relative", flex: 1, minWidth: "12rem", display: "flex", alignItems: "center" }}>
                <IconSearch size={16} className="muted" />
                <label className="sr" htmlFor="q">Search</label>
                <input
                  id="q"
                  className="input grow"
                  style={{ border: 0, background: "transparent", paddingLeft: "0.55rem", boxShadow: "none" }}
                  defaultValue={q}
                  key={q}
                  placeholder="Search a shop, kind of place, or nagar..."
                  onKeyDown={(e) => { if (e.key === "Enter") set({ q: (e.target as HTMLInputElement).value.trim() || null }); }}
                  onBlur={(e) => { if (e.target.value.trim() !== q) set({ q: e.target.value.trim() || null }); }}
                />
              </div>
            </div>

            <div className="filter-line">
              <label className="sr" htmlFor="cat">Kind of place</label>
              <select id="cat" className="input grow" value={cat} onChange={(e) => set({ cat: e.target.value || null })}>
                <option value="">All categories</option>
                {PARENTS.map((p) => (
                  <optgroup key={p.id} label={p.name}>
                    <option value={p.id}>All {p.name.toLowerCase()}</option>
                    {p.children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </optgroup>
                ))}
              </select>
              <label className="sr" htmlFor="ng">Nagar</label>
              <select id="ng" className="input grow" value={nagar} onChange={(e) => set({ nagar: e.target.value || null })}>
                <option value="">Every nagar</option>
                {town?.nagars.map((n) => <option key={n.slug} value={n.slug}>{n.name}</option>)}
              </select>
            </div>

            <div className="filter-line">
              <label className="toggle"><input type="checkbox" checked={open} onChange={(e) => set({ open: e.target.checked ? "1" : null })} />Open now</label>
              <label className="toggle"><input type="checkbox" checked={near} onChange={(e) => { set({ near: e.target.checked ? "1" : null, ref: null }); if (e.target.checked && !me) locate(); }} />Nearest first</label>
              <label className="toggle"><input type="checkbox" checked={group} onChange={(e) => set({ group: e.target.checked ? "1" : null })} />Group by nagar</label>
              <label className="toggle"><input type="checkbox" checked={showClosed} onChange={(e) => set({ closed: e.target.checked ? "1" : null })} />Include closed</label>
            </div>

            {landmark && (
              <div className="msg info" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.6rem" }}>
                <span>Sorted by distance from <b>{landmark.name}</b></span>
                <button className="icon-btn" onClick={() => set({ ref: null })}>Clear</button>
              </div>
            )}
            {geoMsg && <p className="msg info">{geoMsg}</p>}
          </div>

          {groups ? (
            groups.map(([name, list]) => (
              <section key={name}>
                <h2 className="group-title"><span>{name}</span><span className="tag">{list.length}</span></h2>
                <div className="place-list">{list.map((p) => <Card key={p.id} p={p} />)}</div>
              </section>
            ))
          ) : (
            <div className="place-list">{shown.map((p) => <Card key={p.id} p={p} />)}</div>
          )}

          {town && rows.length === 0 && (
            <div className="msg info" style={{ marginTop: "1rem" }}>
              Nothing matches your filters. Try fewer words, switch off &ldquo;Open now&rdquo;, or <Link href="/add">add this place</Link> if you know it.
            </div>
          )}
          {rows.length > limit && (
            <div className="actions">
              <button className="btn quiet" onClick={() => setLimit((l) => l + PAGE)}>
                Show {Math.min(PAGE, rows.length - limit)} more places
              </button>
            </div>
          )}
        </div>

        <div className={`mapcol${showMap ? "" : " hidden-sm"}`}>
          {town && (
            <MapView
              center={origin ?? town.center}
              zoom={14}
              pins={pins}
              activeId={activeId}
              fitPins={pins.length > 1}
              tall
              ariaLabel="Map of results"
            />
          )}
        </div>
      </div>
    </div>
  );
}
