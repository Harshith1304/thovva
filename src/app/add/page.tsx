"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { PARENTS, parentById } from "@/lib/categories";
import { supabase } from "@/lib/supabase";
import { useUser, useIsAdmin } from "@/lib/useUser";
import { invalidateTownCache, useTown } from "@/lib/usePlaces";
import { DAYS, buildHours } from "@/lib/hoursBuilder";
import { parseMapLinkOrCoords, searchSircillaOSM, type NominatimHit } from "@/lib/gmapsParser";
import { IconCrosshair, IconLink, IconSearch } from "@/components/Icons";
import type { LatLng } from "@/types";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false, loading: () => <div className="map-shell"><div className="map tall" /></div> });
type Kind = "place" | "nagar" | "landmark";
const KIND_LABEL: Record<Kind, string> = { place: "Shop / office / service", nagar: "Nagar / colony", landmark: "Landmark / chowk" };

const HOURS_PRESETS = [
  { label: "9 AM – 9 PM", open: "09:00", close: "21:00" },
  { label: "7 AM – 10 PM", open: "07:00", close: "22:00" },
  { label: "10 AM – 5 PM", open: "10:00", close: "17:00" },
  { label: "8 AM – 8 PM", open: "08:00", close: "20:00" },
];

export default function AddPage() {
  const town = useTown();
  const { user } = useUser();
  const { admin } = useIsAdmin(user);
  const [kind, setKind] = useState<Kind>("place");
  const [parent, setParent] = useState("");
  const [cat, setCat] = useState("");
  const [name, setName] = useState("");
  const [te, setTe] = useState("");
  const [nagar, setNagar] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [details, setDetails] = useState("");
  const [contact, setContact] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");

  const [hoursMode, setHoursMode] = useState<"unknown" | "24h" | "set">("unknown");
  const [days, setDays] = useState<string[]>([...DAYS]);
  const [w1, setW1] = useState({ open: "09:00", close: "21:00" });
  const [split, setSplit] = useState(false);
  const [w2, setW2] = useState({ open: "17:00", close: "21:00" });

  const [pin, setPin] = useState<LatLng | null>(null);
  const [smartInput, setSmartInput] = useState("");
  const [nomHits, setNomHits] = useState<NominatimHit[]>([]);
  const [searching, setSearching] = useState(false);

  const [trap, setTrap] = useState("");
  const [msg, setMsg] = useState<{ text: string; kind: "ok" | "err" | "info" } | null>(null);
  const [busy, setBusy] = useState(false);

  const hours = buildHours(hoursMode, days, w1, split ? w2 : null);
  const children = parentById(parent)?.children ?? [];

  function locate() {
    if (!navigator.geolocation) { setMsg({ text: "This browser cannot share location. Tap the map instead.", kind: "err" }); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { setPin({ lat: p.coords.latitude, lng: p.coords.longitude }); setMsg({ text: "Pin dropped at your current GPS position.", kind: "ok" }); },
      () => setMsg({ text: "Location is blocked. Tap the map or paste a Google Maps link instead.", kind: "err" }),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function handleSmartLookup() {
    const raw = smartInput.trim();
    if (!raw) return;
    setNomHits([]);
    const parsed = parseMapLinkOrCoords(raw);
    if (parsed) {
      if (!parsed.inBounds) {
        setMsg({ text: "Those coordinates are outside the Sircilla coverage area (18.0–18.8, 78.4–79.3).", kind: "err" });
        return;
      }
      setPin({ lat: parsed.lat, lng: parsed.lng });
      if (parsed.name && !name.trim()) setName(parsed.name);
      if (parsed.sourceUrl) setSourceUrl(parsed.sourceUrl);
      setMsg({ text: `Got exact pin${parsed.name ? ` & name "${parsed.name}"` : ""} from link (${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)}).`, kind: "ok" });
      return;
    }

    // Otherwise run free OpenStreetMap Nominatim search inside Sircilla
    setSearching(true);
    setMsg(null);
    try {
      const hits = await searchSircillaOSM(raw);
      setNomHits(hits);
      if (!hits.length) setMsg({ text: "No map match found in Sircilla. Try pasting a Google Maps share link or tapping the map directly.", kind: "info" });
    } catch {
      setMsg({ text: "Map search is unavailable right now. Paste a Google Maps link or tap the map.", kind: "err" });
    } finally {
      setSearching(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (trap) { setMsg({ text: "Sent. It will appear after a quick check.", kind: "ok" }); return; }
    if (kind === "place" && !cat) { setMsg({ text: "Choose what kind of place it is.", kind: "err" }); return; }
    if (!pin) { setMsg({ text: "Drop a pin: paste a Google Maps link, tap the map, or use My location.", kind: "err" }); return; }
    if (hoursMode === "set" && (!days.length || !w1.open || !w1.close)) { setMsg({ text: "Pick open days and times, or select Don't know.", kind: "err" }); return; }
    const last = Number(localStorage.getItem("thovva-last-submit") || 0);
    if (!admin && Date.now() - last < 12000) { setMsg({ text: "Please wait a few seconds before sending another.", kind: "err" }); return; }

    setBusy(true);
    setMsg(null);
    const { error } = await supabase.from("submissions").insert({
      kind,
      name: name.trim(),
      name_te: te.trim() || null,
      category: kind === "place" ? cat : null,
      nagar: kind === "place" ? nagar || null : null,
      address: address.trim() || null,
      phone: kind === "place" ? phone.trim() || null : null,
      hours: kind === "place" && hours ? hours : null,
      details: details.trim() || null,
      contact: contact.trim() || null,
      source_url: sourceUrl.trim() || null,
      submitted_by: user?.id ?? null,
      lat: pin.lat,
      lng: pin.lng,
      status: admin ? "approved" : "pending",
    });
    setBusy(false);

    if (error) {
      setMsg({ text: `Could not send it: ${error.message}`, kind: "err" });
      return;
    }
    localStorage.setItem("thovva-last-submit", String(Date.now()));
    if (admin) invalidateTownCache();
    setMsg({ text: admin ? "Published live immediately!" : "Thank you! It is queued for admin approval and goes live right after.", kind: "ok" });
    setName(""); setTe(""); setAddress(""); setPhone(""); setDetails(""); setSourceUrl(""); setSmartInput(""); setPin(null); setHoursMode("unknown");
  }

  return (
    <div className="section">
      <div className="section-head" style={{ marginBottom: "1.2rem" }}>
        <div>
          <h1 className="section-title" style={{ fontSize: "clamp(1.7rem, 3.2vw, 2.2rem)" }}>Add a place</h1>
          <p className="section-sub">Help map every shop, clinic, nagar, and landmark in Sircilla. No account required.</p>
        </div>
      </div>

      {!supabase ? (
        <p className="msg info">Submissions switch on once the site is connected to Supabase (see README, step 4).</p>
      ) : (
        <div className="place-grid">
          <div className="card">
            <div className="smart-bar">
              <div className="smart-bar-title">
                <IconLink size={16} /> Quick pin: paste Google Maps link, coordinates, or search
              </div>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <input
                  className="input grow"
                  value={smartInput}
                  onChange={(e) => setSmartInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleSmartLookup(); } }}
                  placeholder="https://google.com/maps/place/...  or  18.3895, 78.8091  or  area name"
                />
                <button type="button" className="btn sm" onClick={handleSmartLookup} disabled={searching}>
                  <IconSearch size={14} /> {searching ? "Finding..." : "Grab pin"}
                </button>
              </div>
              {nomHits.length > 0 && (
                <div className="nom-results">
                  {nomHits.map((h, i) => (
                    <button
                      key={i}
                      type="button"
                      className="nom-hit"
                      onClick={() => {
                        setPin({ lat: h.lat, lng: h.lng });
                        if (!name.trim()) setName(h.name);
                        setNomHits([]);
                        setMsg({ text: `Pin set from OpenStreetMap: ${h.name}`, kind: "ok" });
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.displayName}</span>
                      <span className="muted" style={{ flexShrink: 0 }}>Use</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form className="form" onSubmit={submit}>
              <div className="field">
                <label>What are you adding?</label>
                <div className="segmented" role="radiogroup">
                  {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
                    <button key={k} type="button" className={kind === k ? "active" : ""} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>
                  ))}
                </div>
              </div>

              {kind === "place" && (
                <div className="form-row">
                  <div className="field">
                    <label htmlFor="pr">Group</label>
                    <select id="pr" required className="input" value={parent} onChange={(e) => { setParent(e.target.value); setCat(""); }}>
                      <option value="">Choose a group</option>
                      {PARENTS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="ct">Kind of place</label>
                    <select id="ct" required className="input" value={cat} onChange={(e) => setCat(e.target.value)} disabled={!parent}>
                      <option value="">{parent ? "Choose category" : "Choose a group first"}</option>
                      {children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                </div>
              )}

              <div className="form-row">
                <div className="field">
                  <label htmlFor="nm">Name</label>
                  <input id="nm" required minLength={2} maxLength={120} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sri Sai Tiffin Centre" />
                </div>
                <div className="field">
                  <label htmlFor="te">Name in Telugu (optional)</label>
                  <input id="te" lang="te" maxLength={120} className="input te" value={te} onChange={(e) => setTe(e.target.value)} placeholder="ఉదా: శ్రీ సాయి టిఫిన్" />
                </div>
              </div>

              {kind === "place" && (
                <div className="form-row">
                  <div className="field">
                    <label htmlFor="ng">Nagar</label>
                    <select id="ng" className="input" value={nagar} onChange={(e) => setNagar(e.target.value)}>
                      <option value="">Auto-detect from pin</option>
                      {town?.nagars.map((n) => <option key={n.slug} value={n.slug}>{n.name}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="ph">Phone (optional)</label>
                    <input id="ph" inputMode="tel" maxLength={40} className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 ..." />
                  </div>
                </div>
              )}

              <div className="field">
                <label htmlFor="ad">{kind === "place" ? "Address or nearby landmark" : "Nearby landmark or description"}</label>
                <input id="ad" maxLength={240} className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="e.g. Beside Old Bus Stand" />
              </div>

              {kind === "place" && (
                <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
                  <legend style={{ marginBottom: "0.4rem" }}>Opening hours</legend>
                  <div className="filter-line">
                    {([["unknown", "Don't know"], ["24h", "Open 24 hours"], ["set", "Set hours"]] as const).map(([v, l]) => (
                      <label key={v} className="toggle"><input type="radio" name="hm" checked={hoursMode === v} onChange={() => setHoursMode(v)} />{l}</label>
                    ))}
                  </div>
                  {hoursMode === "set" && (
                    <div style={{ display: "grid", gap: "0.7rem", marginTop: "0.65rem" }}>
                      <div className="filter-line">
                        {HOURS_PRESETS.map((pr) => (
                          <button key={pr.label} type="button" className="icon-btn" onClick={() => setW1({ open: pr.open, close: pr.close })}>{pr.label}</button>
                        ))}
                      </div>
                      <div className="filter-line">
                        {DAYS.map((d) => (
                          <label key={d} className="toggle">
                            <input type="checkbox" checked={days.includes(d)} onChange={(e) => setDays(e.target.checked ? [...days, d] : days.filter((x) => x !== d))} />
                            {d}
                          </label>
                        ))}
                      </div>
                      <div className="form-row">
                        <div className="field"><label>Opens</label><input type="time" className="input" value={w1.open} onChange={(e) => setW1({ ...w1, open: e.target.value })} /></div>
                        <div className="field"><label>Closes</label><input type="time" className="input" value={w1.close} onChange={(e) => setW1({ ...w1, close: e.target.value })} /></div>
                      </div>
                      <label className="toggle" style={{ width: "fit-content" }}>
                        <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} />
                        Afternoon break (reopens in evening)
                      </label>
                      {split && (
                        <div className="form-row">
                          <div className="field"><label>Reopens</label><input type="time" className="input" value={w2.open} onChange={(e) => setW2({ ...w2, open: e.target.value })} /></div>
                          <div className="field"><label>Closes</label><input type="time" className="input" value={w2.close} onChange={(e) => setW2({ ...w2, close: e.target.value })} /></div>
                        </div>
                      )}
                      <small>Formatted as: <b>{hours || "incomplete"}</b></small>
                    </div>
                  )}
                </fieldset>
              )}

              <div className="field">
                <label htmlFor="dt">{parent === "govt" ? "Department, officer or services (optional)" : "Extra details (optional)"}</label>
                <textarea id="dt" maxLength={800} className="input" value={details} onChange={(e) => setDetails(e.target.value)} />
              </div>

              <div className="field">
                <label htmlFor="co">Your phone or email (optional)</label>
                <input id="co" maxLength={120} className="input" value={contact} onChange={(e) => setContact(e.target.value)} />
                <small>Only visible to the site admin in case a detail needs checking.</small>
              </div>

              <div className="sr" aria-hidden="true">
                <label>Leave empty<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
              </div>

              <div className="actions" style={{ margin: 0 }}>
                <button className="btn primary" disabled={busy}>{admin ? "Publish live now" : "Send for approval"}</button>
              </div>
              {msg && <p className={`msg ${msg.kind}`} role="status">{msg.text}</p>}
            </form>
          </div>

          <div className="mapcol">
            <div className="card" style={{ padding: "1rem" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.7rem", marginBottom: "0.7rem", flexWrap: "wrap" }}>
                <div>
                  <h2 className="section-title" style={{ fontSize: "1.2rem" }}>Pin location</h2>
                  <p className="muted" style={{ fontSize: "0.86rem" }}>
                    {pin ? <>Set at <b>{pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}</b></> : "Tap the map, paste a link, or use GPS."}
                  </p>
                </div>
                <button type="button" className="btn quiet sm" onClick={locate}><IconCrosshair size={15} /> My location</button>
              </div>
              {town && (
                <MapView
                  center={pin ?? town.center}
                  zoom={pin ? 18 : 15}
                  pins={pin ? [{ id: "pin", lat: pin.lat, lng: pin.lng, label: name || "New place" }] : []}
                  onPick={setPin}
                  tall
                  ariaLabel="Tap to place the pin"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
