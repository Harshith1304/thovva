"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { PARENTS } from "@/lib/categories";
import { supabase } from "@/lib/supabase";
import { useUser, useIsAdmin } from "@/lib/useUser";
import { useTown } from "@/lib/usePlaces";
import { gmapsPlace } from "@/lib/geo";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false, loading: () => <div className="map" /> });

type Sub = {
  id: string; kind: "place" | "nagar" | "landmark"; name: string; name_te: string | null; category: string | null; nagar: string | null;
  address: string | null; phone: string | null; hours: string | null; details: string | null; contact: string | null;
  lat: number; lng: number; status: "pending" | "approved" | "rejected"; created_at: string;
};
type Tab = Sub["status"];

export default function AdminPage() {
  const { user, loading, configured } = useUser();
  const { admin, checked } = useIsAdmin(user);
  const town = useTown();
  const [tab, setTab] = useState<Tab>("pending");
  const [rows, setRows] = useState<Sub[]>([]);
  const [counts, setCounts] = useState<Record<Tab, number>>({ pending: 0, approved: 0, rejected: 0 });
  const [openMap, setOpenMap] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    if (!supabase || !admin) return;
    const { data, error } = await supabase.from("submissions").select("*").eq("status", tab).order("created_at", { ascending: tab !== "pending" ? false : true });
    if (error) { setMsg("Could not load suggestions."); return; }
    setRows((data as Sub[]) ?? []);
    const c = { pending: 0, approved: 0, rejected: 0 } as Record<Tab, number>;
    for (const s of ["pending", "approved", "rejected"] as Tab[]) {
      const r = await supabase.from("submissions").select("id", { count: "exact", head: true }).eq("status", s);
      c[s] = r.count ?? 0;
    }
    setCounts(c);
  }, [admin, tab]);
  useEffect(() => { load(); }, [load]);

  const edit = (id: string, patch: Partial<Sub>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  async function decide(r: Sub, status: Tab) {
    if (!supabase) return;
    setMsg("");
    const { error } = await supabase.from("submissions").update({
      name: r.name.trim(), name_te: r.name_te?.trim() || null, category: r.kind === "place" ? r.category : null, nagar: r.nagar || null,
      address: r.address?.trim() || null, phone: r.phone?.trim() || null, hours: r.hours?.trim() || null, details: r.details?.trim() || null,
      lat: r.lat, lng: r.lng, status, reviewed_at: new Date().toISOString(),
    }).eq("id", r.id);
    if (error) setMsg(`Could not save: ${error.message}`); else { setMsg(status === "approved" ? "Approved. It is live now." : status === "rejected" ? "Rejected." : "Moved back to pending."); load(); }
  }
  async function remove(r: Sub) {
    if (!supabase || !confirm(`Delete "${r.name}" permanently?`)) return;
    await supabase.from("submissions").delete().eq("id", r.id); load();
  }

  if (!configured) return <p className="msg" style={{ marginTop: "2rem" }}>Connect Supabase first (README, step 4).</p>;
  if (loading || !checked) return <p style={{ paddingTop: "2rem" }}>Loading</p>;
  if (!user) return <div className="section"><p>Sign in with the admin account.</p><div className="actions"><Link className="btn" href="/login?next=/admin">Sign in</Link></div></div>;
  if (!admin) return <div className="section"><p className="msg err">This account is not an admin. Add it in the database (README, step 4), then reload.</p></div>;

  return (
    <div className="section">
      <h1 className="section-title">Suggestions</h1>
      <div className="line" style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem" }}>
        {(["pending", "approved", "rejected"] as Tab[]).map((t) => (
          <button key={t} className={`btn quiet${tab === t ? " on" : ""}`} onClick={() => { setTab(t); setOpenMap(null); }}>{t[0].toUpperCase() + t.slice(1)} ({counts[t]})</button>
        ))}
      </div>
      {msg && <p className="msg" role="status">{msg}</p>}
      {rows.length === 0 && <p className="muted" style={{ marginTop: "1rem" }}>Nothing here.</p>}

      {rows.map((r) => (
        <article key={r.id} style={{ borderTop: "1px solid var(--text)", padding: "1.2rem 0", display: "grid", gap: "0.8rem", maxWidth: 760 }}>
          <p className="muted">{r.kind === "place" ? "Place" : r.kind === "nagar" ? "Nagar" : "Landmark"}, sent {new Date(r.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}{r.contact ? `, contact: ${r.contact}` : ""}</p>
          <div className="form" style={{ maxWidth: "none", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
            <div className="field"><label>Name</label><input className="input" value={r.name} onChange={(e) => edit(r.id, { name: e.target.value })} /></div>
            <div className="field"><label>Telugu name</label><input className="input te" value={r.name_te ?? ""} onChange={(e) => edit(r.id, { name_te: e.target.value })} /></div>
            {r.kind === "place" && (
              <div className="field"><label>Kind</label>
                <select className="input" value={r.category ?? ""} onChange={(e) => edit(r.id, { category: e.target.value })}>
                  <option value="">Choose</option>{PARENTS.map((p) => <optgroup key={p.id} label={p.name}>{p.children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
                </select></div>
            )}
            {r.kind === "place" && (
              <div className="field"><label>Nagar</label>
                <select className="input" value={r.nagar ?? ""} onChange={(e) => edit(r.id, { nagar: e.target.value || null })}><option value="">Auto by pin</option>{town?.nagars.map((n) => <option key={n.slug} value={n.slug}>{n.name}</option>)}</select></div>
            )}
            <div className="field"><label>Address</label><input className="input" value={r.address ?? ""} onChange={(e) => edit(r.id, { address: e.target.value })} /></div>
            {r.kind === "place" && <div className="field"><label>Phone</label><input className="input" value={r.phone ?? ""} onChange={(e) => edit(r.id, { phone: e.target.value })} /></div>}
            {r.kind === "place" && <div className="field"><label>Hours</label><input className="input" value={r.hours ?? ""} onChange={(e) => edit(r.id, { hours: e.target.value })} /></div>}
            <div className="field"><label>Latitude</label><input className="input" type="number" step="any" value={r.lat} onChange={(e) => edit(r.id, { lat: parseFloat(e.target.value) })} /></div>
            <div className="field"><label>Longitude</label><input className="input" type="number" step="any" value={r.lng} onChange={(e) => edit(r.id, { lng: parseFloat(e.target.value) })} /></div>
          </div>
          {r.details && <p><b>Note:</b> {r.details}</p>}
          <div className="actions" style={{ margin: 0 }}>
            <button className="btn" onClick={() => decide(r, "approved")}>{tab === "approved" ? "Save changes" : "Approve"}</button>
            {tab !== "rejected" && <button className="btn quiet" onClick={() => decide(r, "rejected")}>Reject</button>}
            {tab !== "pending" && <button className="btn quiet" onClick={() => decide(r, "pending")}>Move to pending</button>}
            <button className="btn quiet" onClick={() => setOpenMap(openMap === r.id ? null : r.id)}>{openMap === r.id ? "Hide map" : "Check on map"}</button>
            <a className="btn quiet" target="_blank" rel="noopener noreferrer" href={gmapsPlace(r)}>Google Maps</a>
            <button className="btn quiet" onClick={() => remove(r)}>Delete</button>
          </div>
          {openMap === r.id && <MapView center={r} zoom={18} pins={[{ id: r.id, lat: r.lat, lng: r.lng, label: r.name }]} onPick={(p) => edit(r.id, p)} ariaLabel="Tap to move the pin" />}
        </article>
      ))}
    </div>
  );
}
