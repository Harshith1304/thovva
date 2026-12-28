"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { PARENTS, parentById } from "@/lib/categories";
import { supabase } from "@/lib/supabase";
import { useUser, useIsAdmin } from "@/lib/useUser";
import { useTown } from "@/lib/usePlaces";
import { DAYS, buildHours } from "@/lib/hoursBuilder";
import type { LatLng } from "@/types";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false, loading: () => <div className="map" /> });
type Kind = "place" | "nagar" | "landmark";
const KIND_LABEL: Record<Kind, string> = { place: "Shop, office or service", nagar: "Nagar or colony", landmark: "Landmark (chowk, statue, junction)" };

export default function AddPage() {
  const town = useTown();
  const { user } = useUser();
  const { admin } = useIsAdmin(user);
  const [kind, setKind] = useState<Kind>("place");
  const [parent, setParent] = useState("");
  const [cat, setCat] = useState("");
  const [name, setName] = useState(""); const [te, setTe] = useState("");
  const [nagar, setNagar] = useState(""); const [address, setAddress] = useState(""); const [phone, setPhone] = useState("");
  const [details, setDetails] = useState(""); const [contact, setContact] = useState("");
  const [hoursMode, setHoursMode] = useState<"unknown" | "24h" | "set">("unknown");
  const [days, setDays] = useState<string[]>([...DAYS]);
  const [w1, setW1] = useState({ open: "09:00", close: "21:00" });
  const [split, setSplit] = useState(false);
  const [w2, setW2] = useState({ open: "17:00", close: "21:00" });
  const [pin, setPin] = useState<LatLng | null>(null);
  const [trap, setTrap] = useState("");
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const hours = buildHours(hoursMode, days, w1, split ? w2 : null);
  const children = parentById(parent)?.children ?? [];

  function locate() {
    if (!navigator.geolocation) { setMsg({ text: "This browser cannot share location. Tap the map instead.", err: true }); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { setPin({ lat: p.coords.latitude, lng: p.coords.longitude }); setMsg(null); },
      () => setMsg({ text: "Location is blocked. Tap the map to place the pin instead.", err: true }),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (trap) { setMsg({ text: "Sent. It will appear after a quick check." }); return; }
    if (kind === "place" && !cat) { setMsg({ text: "Choose what kind of place it is.", err: true }); return; }
    if (!pin) { setMsg({ text: "Drop a pin: tap the map, or use My location while standing at the spot.", err: true }); return; }
    if (hoursMode === "set" && (!days.length || !w1.open || !w1.close)) { setMsg({ text: "Pick the open days and opening and closing times, or choose Don't know.", err: true }); return; }
    const last = Number(localStorage.getItem("thovva-last-submit") || 0);
    if (Date.now() - last < 15000) { setMsg({ text: "Please wait a few seconds before sending another.", err: true }); return; }
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("submissions").insert({
      kind, name: name.trim(), name_te: te.trim() || null, category: kind === "place" ? cat : null, nagar: kind === "place" ? nagar || null : null,
      address: address.trim() || null, phone: kind === "place" ? phone.trim() || null : null, hours: kind === "place" && hours ? hours : null,
      details: details.trim() || null, contact: contact.trim() || null, lat: pin.lat, lng: pin.lng, status: admin ? "approved" : "pending",
    });
    setBusy(false);
    if (error) { setMsg({ text: "Could not send it. Check that the pin is inside Sircilla and the fields are filled, then try again.", err: true }); return; }
    localStorage.setItem("thovva-last-submit", String(Date.now()));
    setMsg({ text: admin ? "Published." : "Thank you. It will appear after a quick check." });
    setName(""); setTe(""); setAddress(""); setPhone(""); setDetails(""); setPin(null); setHoursMode("unknown");
  }

  return (
    <div className="section">
      <h1 className="section-title">Add a place</h1>
      <p className="muted" style={{ marginBottom: "1.4rem", maxWidth: "56ch" }}>For anything missing or wrong. No account needed. Stand at the spot if you can, so the pin is exact.</p>
      {!supabase ? <p className="msg">Submissions switch on once the site is connected to its database (see README, step 4).</p> : (
        <div className="place-grid">
          <form className="form" onSubmit={submit}>
            <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend style={{ fontWeight: 600, marginBottom: "0.4rem" }}>What are you adding?</legend>
              {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
                <label key={k} className="toggle" style={{ marginBottom: "0.4rem", width: "fit-content" }}><input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />{KIND_LABEL[k]}</label>
              ))}
            </fieldset>

            {kind === "place" && (
              <>
                <div className="field"><label htmlFor="pr">Group</label>
                  <select id="pr" required className="input" value={parent} onChange={(e) => { setParent(e.target.value); setCat(""); }}>
                    <option value="">Choose a group</option>{PARENTS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select></div>
                <div className="field"><label htmlFor="ct">Kind of place</label>
                  <select id="ct" required className="input" value={cat} onChange={(e) => setCat(e.target.value)} disabled={!parent}>
                    <option value="">{parent ? "Choose" : "Choose a group first"}</option>{children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  {parent === "govt" && <small>For example: MRO or revenue office, police station, electricity office, welfare office, ration shop.</small>}</div>
              </>
            )}

            <div className="field"><label htmlFor="nm">Name</label><input id="nm" required minLength={2} maxLength={120} className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="field"><label htmlFor="te">Name in Telugu (optional)</label><input id="te" lang="te" maxLength={120} className="input te" value={te} onChange={(e) => setTe(e.target.value)} /></div>

            {kind === "place" && (
              <div className="field"><label htmlFor="ng">Nagar</label>
                <select id="ng" className="input" value={nagar} onChange={(e) => setNagar(e.target.value)}><option value="">Not sure, pick by pin</option>{town?.nagars.map((n) => <option key={n.slug} value={n.slug}>{n.name}</option>)}</select></div>
            )}
            <div className="field"><label htmlFor="ad">{kind === "place" ? "Address or nearby landmark" : "Nearby landmark or description"}</label><input id="ad" maxLength={240} className="input" value={address} onChange={(e) => setAddress(e.target.value)} /></div>

            {kind === "place" && (
              <>
                <div className="field"><label htmlFor="ph">Phone (optional)</label><input id="ph" inputMode="tel" maxLength={40} className="input" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
                <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
                  <legend style={{ fontWeight: 600, marginBottom: "0.4rem" }}>Opening hours</legend>
                  <div className="line" style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                    {([["unknown", "Don't know"], ["24h", "Open 24 hours"], ["set", "Set the hours"]] as const).map(([v, l]) => (
                      <label key={v} className="toggle"><input type="radio" name="hm" checked={hoursMode === v} onChange={() => setHoursMode(v)} />{l}</label>
                    ))}
                  </div>
                  {hoursMode === "set" && (
                    <div style={{ display: "grid", gap: "0.7rem", marginTop: "0.6rem" }}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                        {DAYS.map((d) => <label key={d} className="toggle"><input type="checkbox" checked={days.includes(d)} onChange={(e) => setDays(e.target.checked ? [...days, d] : days.filter((x) => x !== d))} />{d}</label>)}
                      </div>
                      <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", flexWrap: "wrap" }}>
                        <label>Opens <input type="time" className="input" value={w1.open} onChange={(e) => setW1({ ...w1, open: e.target.value })} /></label>
                        <label>Closes <input type="time" className="input" value={w1.close} onChange={(e) => setW1({ ...w1, close: e.target.value })} /></label>
                      </div>
                      <label className="toggle" style={{ width: "fit-content" }}><input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} />Closes in the afternoon and reopens</label>
                      {split && (
                        <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", flexWrap: "wrap" }}>
                          <label>Reopens <input type="time" className="input" value={w2.open} onChange={(e) => setW2({ ...w2, open: e.target.value })} /></label>
                          <label>Closes <input type="time" className="input" value={w2.close} onChange={(e) => setW2({ ...w2, close: e.target.value })} /></label>
                        </div>
                      )}
                      <small>Saved as: {hours || "incomplete"}</small>
                    </div>
                  )}
                </fieldset>
              </>
            )}

            <div className="field"><label htmlFor="dt">{parent === "govt" ? "Department, officer or services (optional)" : "Anything else people should know (optional)"}</label><textarea id="dt" maxLength={800} className="input" value={details} onChange={(e) => setDetails(e.target.value)} /></div>
            <div className="field"><label htmlFor="co">Your phone or email (optional)</label><input id="co" maxLength={120} className="input" value={contact} onChange={(e) => setContact(e.target.value)} /><small>Only the site admin sees this, in case a detail needs checking.</small></div>

            <div className="sr" aria-hidden="true"><label>Leave this empty<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>

            <div><button className="btn" disabled={busy}>{admin ? "Publish now" : "Send for checking"}</button></div>
            {msg && <p className={`msg${msg.err ? " err" : ""}`} role="status">{msg.text}</p>}
          </form>

          <div>
            <h2 className="section-title" style={{ fontSize: "1.3rem" }}>Location</h2>
            <div className="actions" style={{ marginTop: 0 }}>
              <button type="button" className="btn quiet" onClick={locate}>Use my location</button>
            </div>
            <p style={{ marginBottom: "0.5rem" }}>{pin ? <>Pin set at <b>{pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}</b>. Tap the map to move it.</> : "Tap the map on the exact spot, or use your location."}</p>
            {town && <MapView center={pin ?? town.center} zoom={pin ? 18 : 15} pins={pin ? [{ id: "pin", lat: pin.lat, lng: pin.lng, label: "New place" }] : []} onPick={setPin} tall ariaLabel="Tap to place the pin" />}
          </div>
        </div>
      )}
    </div>
  );
}
