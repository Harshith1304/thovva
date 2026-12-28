"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { PARENTS, parentOfChild } from "@/lib/categories";
import { supabase } from "@/lib/supabase";
import { useUser } from "@/lib/useUser";
import { useTown } from "@/lib/usePlaces";
import { parseMapLinkOrCoords } from "@/lib/gmapsParser";
import { IconLink, IconX } from "./Icons";
import type { ChangeRequestType, LatLng, Place, PlacePatch } from "@/types";

const MapView = dynamic(() => import("./MapView"), { ssr: false, loading: () => <div className="map-shell"><div className="map compact" /></div> });

type Props = {
  place: Place;
  onClose: () => void;
};

const REQ_TABS: { id: ChangeRequestType; label: string }[] = [
  { id: "edit", label: "Edit details" },
  { id: "temp_closed", label: "Temp. closed" },
  { id: "closed", label: "Permanently closed" },
  { id: "duplicate", label: "Duplicate" },
];

export default function SuggestEditModal({ place, onClose }: Props) {
  const { user } = useUser();
  const town = useTown();
  const [reqType, setReqType] = useState<ChangeRequestType>(place.placeStatus === "closed" ? "reopen" : "edit");

  const [name, setName] = useState(place.name);
  const [te, setTe] = useState(place.te ?? "");
  const [parent, setParent] = useState(place.parent);
  const [cat, setCat] = useState(place.cat);
  const [nagar, setNagar] = useState(place.nagar ?? "");
  const [address, setAddress] = useState(place.address ?? "");
  const [phone, setPhone] = useState(place.phone ?? "");
  const [hours, setHours] = useState(place.hours ?? "");
  const [website, setWebsite] = useState(place.website ?? "");
  const [pin, setPin] = useState<LatLng>({ lat: place.lat, lng: place.lng });
  const [gmapsInput, setGmapsInput] = useState("");
  const [dupOf, setDupOf] = useState("");
  const [note, setNote] = useState("");
  const [contact, setContact] = useState("");
  const [trap, setTrap] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: "ok" | "err" | "info" } | null>(null);

  const selectedParent = PARENTS.find((p) => p.id === parent);

  function applyGmapsLink() {
    const parsed = parseMapLinkOrCoords(gmapsInput);
    if (!parsed) {
      setMsg({ text: "Could not read coordinates from that link. Paste a Google Maps share link or '18.3895, 78.8091'.", kind: "err" });
      return;
    }
    if (!parsed.inBounds) {
      setMsg({ text: "Those coordinates are outside the Sircilla coverage area.", kind: "err" });
      return;
    }
    setPin({ lat: parsed.lat, lng: parsed.lng });
    setMsg({ text: `Pin updated to ${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)}.`, kind: "ok" });
  }

  function buildChanges(): PlacePatch {
    const patch: PlacePatch = {};
    if (reqType === "edit") {
      if (name.trim() && name.trim() !== place.name) patch.name = name.trim();
      if (te.trim() !== (place.te ?? "")) patch.te = te.trim();
      if (cat && cat !== place.cat) patch.cat = cat;
      if (nagar !== (place.nagar ?? "")) patch.nagar = nagar;
      if (address.trim() !== (place.address ?? "")) patch.address = address.trim();
      if (phone.trim() !== (place.phone ?? "")) patch.phone = phone.trim();
      if (hours.trim() !== (place.hours ?? "")) patch.hours = hours.trim();
      if (website.trim() !== (place.website ?? "")) patch.website = website.trim();
      if (Math.abs(pin.lat - place.lat) > 0.00001 || Math.abs(pin.lng - place.lng) > 0.00001) {
        patch.lat = +pin.lat.toFixed(6);
        patch.lng = +pin.lng.toFixed(6);
      }
    } else if (reqType === "closed") {
      patch.status = "closed";
    } else if (reqType === "temp_closed") {
      patch.status = "temp_closed";
    } else if (reqType === "reopen") {
      patch.status = "open";
    } else if (reqType === "duplicate") {
      patch.status = "duplicate";
      if (dupOf.trim()) patch.duplicate_of = dupOf.trim();
    }
    return patch;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setMsg({ text: "Database not connected yet. Add Supabase keys in .env.local.", kind: "err" });
      return;
    }
    if (trap) {
      setMsg({ text: "Sent for admin review.", kind: "ok" });
      return;
    }
    const changes = buildChanges();
    if (reqType === "edit" && Object.keys(changes).length === 0 && !note.trim()) {
      setMsg({ text: "Change at least one field or add a note describing what needs fixing.", kind: "err" });
      return;
    }
    if (reqType === "duplicate" && !dupOf.trim() && !note.trim()) {
      setMsg({ text: "Tell us which place this duplicates.", kind: "err" });
      return;
    }

    const last = Number(localStorage.getItem("thovva-last-edit") || 0);
    if (Date.now() - last < 10000) {
      setMsg({ text: "Please wait a few seconds before sending another request.", kind: "err" });
      return;
    }

    setBusy(true);
    setMsg(null);
    const { error } = await supabase.from("change_requests").insert({
      place_id: place.id,
      place_name: place.name,
      request_type: reqType,
      changes,
      note: note.trim() || null,
      contact: contact.trim() || null,
      submitted_by: user?.id ?? null,
      status: "pending",
    });
    setBusy(false);

    if (error) {
      setMsg({ text: `Could not send request: ${error.message}`, kind: "err" });
      return;
    }
    localStorage.setItem("thovva-last-edit", String(Date.now()));
    setMsg({ text: "Thanks! Your change request is now waiting for admin approval. Once approved, it goes live immediately.", kind: "ok" });
  }

  const tabs = place.placeStatus === "closed"
    ? [{ id: "reopen" as ChangeRequestType, label: "Reopen place" }, ...REQ_TABS]
    : REQ_TABS;

  const pinMoved = Math.abs(pin.lat - place.lat) > 0.00001 || Math.abs(pin.lng - place.lng) > 0.00001;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="edit-modal-title" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <div className="modal-head">
          <div>
            <h2 id="edit-modal-title">Suggest an edit</h2>
            <p className="muted" style={{ fontSize: "0.9rem", marginTop: "0.2rem" }}>
              {place.name} — reviewed by an admin before going live.
            </p>
          </div>
          <button className="icon-btn round" onClick={onClose} aria-label="Close"><IconX size={18} /></button>
        </div>

        <div className="segmented" role="tablist">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={reqType === t.id} className={reqType === t.id ? "active" : ""} onClick={() => setReqType(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <form className="form" onSubmit={submit}>
          {reqType === "edit" && (
            <>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="ed-name">Name</label>
                  <input id="ed-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
                </div>
                <div className="field">
                  <label htmlFor="ed-te">Telugu name</label>
                  <input id="ed-te" className="input te" lang="te" value={te} onChange={(e) => setTe(e.target.value)} maxLength={120} />
                </div>
              </div>

              <div className="form-row">
                <div className="field">
                  <label htmlFor="ed-parent">Group</label>
                  <select id="ed-parent" className="input" value={parent} onChange={(e) => { setParent(e.target.value); setCat(PARENTS.find((p) => p.id === e.target.value)?.children[0]?.id ?? ""); }}>
                    {PARENTS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ed-cat">Category</label>
                  <select id="ed-cat" className="input" value={cat} onChange={(e) => { setCat(e.target.value); const pr = parentOfChild(e.target.value); if (pr) setParent(pr.id); }}>
                    {(selectedParent?.children ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ed-nagar">Nagar</label>
                  <select id="ed-nagar" className="input" value={nagar} onChange={(e) => setNagar(e.target.value)}>
                    <option value="">Not specified</option>
                    {town?.nagars.map((n) => <option key={n.slug} value={n.slug}>{n.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="ed-addr">Address / landmark</label>
                <input id="ed-addr" className="input" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={240} />
              </div>

              <div className="form-row">
                <div className="field">
                  <label htmlFor="ed-phone">Phone</label>
                  <input id="ed-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} placeholder="+91 ..." />
                </div>
                <div className="field">
                  <label htmlFor="ed-hours">Opening hours</label>
                  <input id="ed-hours" className="input" value={hours} onChange={(e) => setHours(e.target.value)} maxLength={160} placeholder="e.g. Mo-Su 09:00-21:00 or 24/7" />
                </div>
              </div>

              <div className="field">
                <label htmlFor="ed-web">Website (optional)</label>
                <input id="ed-web" className="input" value={website} onChange={(e) => setWebsite(e.target.value)} maxLength={200} placeholder="https://..." />
              </div>

              <div className="field">
                <label>Move pin (tap the map if misplaced)</label>
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.4rem" }}>
                  <input
                    className="input grow"
                    value={gmapsInput}
                    onChange={(e) => setGmapsInput(e.target.value)}
                    placeholder="Or paste Google Maps link / 18.3895, 78.8091"
                  />
                  <button type="button" className="btn quiet sm" onClick={applyGmapsLink}><IconLink size={14} /> Use pin</button>
                </div>
                <MapView
                  center={pin}
                  zoom={17}
                  compact
                  pins={[
                    ...(pinMoved ? [{ id: "old", lat: place.lat, lng: place.lng, label: "Current pin", kind: "old" as const }] : []),
                    { id: "new", lat: pin.lat, lng: pin.lng, label: pinMoved ? "Proposed new pin" : place.name },
                  ]}
                  onPick={setPin}
                  ariaLabel="Tap to adjust the pin location"
                />
                <small>
                  {pinMoved ? <>Proposed move: <b>{pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}</b> (grey dot = current)</> : `Current: ${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`}
                </small>
              </div>
            </>
          )}

          {reqType === "duplicate" && (
            <div className="field">
              <label htmlFor="ed-dup">Which place is the original / better entry?</label>
              <input id="ed-dup" className="input" list="thovva-places-list" value={dupOf} onChange={(e) => setDupOf(e.target.value)} placeholder="Start typing place name or ID..." />
              <datalist id="thovva-places-list">
                {(town?.places ?? []).filter((x) => x.id !== place.id).map((x) => (
                  <option key={x.id} value={x.id}>{x.name}</option>
                ))}
              </datalist>
            </div>
          )}

          {reqType === "closed" && (
            <p className="msg info">This marks the place as permanently closed after admin review, hiding it from default searches.</p>
          )}
          {reqType === "temp_closed" && (
            <p className="msg info">This shows a &ldquo;Temporarily closed&rdquo; banner on the place page until someone reopens it.</p>
          )}
          {reqType === "reopen" && (
            <p className="msg info">Ask the admin to restore this place as open and active.</p>
          )}

          <div className="field">
            <label htmlFor="ed-note">Reason or extra detail {reqType === "edit" ? "(optional)" : ""}</label>
            <textarea id="ed-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="e.g. They shifted near Ambedkar Circle, or Sunday closed now." />
          </div>

          <div className="field">
            <label htmlFor="ed-contact">Your phone or email (optional, admin-only)</label>
            <input id="ed-contact" className="input" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} />
          </div>

          <div className="sr" aria-hidden="true">
            <label>Leave empty<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
          </div>

          {msg && <p className={`msg ${msg.kind}`} role="status">{msg.text}</p>}

          <div className="actions" style={{ margin: 0, justifyContent: "flex-end" }}>
            <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={busy || msg?.kind === "ok"}>
              {busy ? "Sending..." : "Submit request"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
