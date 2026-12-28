"use client";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { formatDistance, gmapsDirections } from "@/lib/geo";
import type { LatLng, Landmark, Nagar } from "@/types";
import type { Pin } from "./MapView";

const MapView = dynamic(() => import("./MapView"), { ssr: false, loading: () => <div className="map tall" /> });

type Step = { instruction: string; distance: number };

export default function DirectionsPanel({ to, name, landmarks, nagars }: { to: LatLng; name: string; landmarks: Landmark[]; nagars: Nagar[] }) {
  const [from, setFrom] = useState<(LatLng & { label: string }) | null>(null);
  const [route, setRoute] = useState<[number, number][]>();
  const [info, setInfo] = useState<{ km: number; min: number; steps: Step[] } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function go(start: LatLng & { label: string }) {
    setFrom(start); setBusy(true); setMsg(""); setInfo(null);
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${start.lng},${start.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`;
      const r = await fetch(url);
      const j = await r.json();
      const leg = j.routes?.[0];
      if (!leg) throw new Error("no route");
      setRoute(leg.geometry.coordinates);
      const steps: Step[] = leg.legs[0].steps.filter((s: any) => s.distance > 0).map((s: any) => ({
        instruction: `${s.maneuver.type === "depart" ? "Head out" : s.maneuver.modifier ? `Turn ${s.maneuver.modifier}` : "Continue"}${s.name ? ` onto ${s.name}` : ""}`, distance: s.distance,
      }));
      setInfo({ km: leg.distance, min: Math.max(1, Math.round(leg.duration / 60)), steps });
    } catch {
      setRoute(undefined);
      setMsg("Could not draw the route right now. Use the Google Maps button for turn-by-turn directions.");
    } finally { setBusy(false); }
  }

  function useMyLocation() {
    if (!navigator.geolocation) { setMsg("This browser cannot share location."); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => go({ lat: p.coords.latitude, lng: p.coords.longitude, label: "Your location" }),
      () => { setBusy(false); setMsg("Location is blocked. Pick a landmark or nagar below, or tap the map."); },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }

  const pins: Pin[] = useMemo(() => {
    const p: Pin[] = [{ id: "dest", lat: to.lat, lng: to.lng, label: name }];
    if (from) p.push({ id: "from", lat: from.lat, lng: from.lng, label: from.label, kind: "start" });
    return p;
  }, [to, name, from]);

  return (
    <div>
      <div className="controls">
        <div className="line">
          <button className="btn" onClick={useMyLocation} disabled={busy}>From my location</button>
          <label className="sr" htmlFor="start">Start from</label>
          <select id="start" className="input" defaultValue="" onChange={(e) => {
            const [kind, id] = e.target.value.split(":");
            const s = kind === "l" ? landmarks.find((l) => l.id === id) : nagars.find((n) => n.slug === id);
            if (s) go({ lat: s.lat, lng: s.lng, label: s.name });
          }}>
            <option value="" disabled>Start from a landmark or nagar</option>
            <optgroup label="Landmarks">{landmarks.map((l) => <option key={l.id} value={`l:${l.id}`}>{l.name}</option>)}</optgroup>
            <optgroup label="Nagars">{nagars.map((n) => <option key={n.slug} value={`n:${n.slug}`}>{n.name}</option>)}</optgroup>
          </select>
        </div>
        <p className="muted">Or tap anywhere on the map to set your starting point.</p>
        {msg && <p className="msg err">{msg}</p>}
      </div>
      <MapView center={to} zoom={15} pins={pins} route={route} fitPins={false} tall onPick={(p) => go({ ...p, label: "Chosen point" })} ariaLabel={`Map to ${name}`} />
      {info && (
        <div style={{ marginTop: "1rem" }}>
          <p><b>{formatDistance(info.km)}</b> by road, about <b>{info.min} min</b> by car or auto, from {from?.label.toLowerCase()}.</p>
          <ol className="steps">{info.steps.slice(0, 14).map((s, i) => <li key={i}>{s.instruction}, {formatDistance(s.distance)}</li>)}</ol>
        </div>
      )}
      <div className="actions">
        <a className="btn quiet" target="_blank" rel="noopener noreferrer" href={gmapsDirections(to, from ?? undefined)}>Directions in Google Maps</a>
        <a className="btn quiet" target="_blank" rel="noopener noreferrer" href={gmapsDirections(to, from ?? undefined, "walking")}>Walking route</a>
      </div>
    </div>
  );
}
