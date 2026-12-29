"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PARENTS, childById } from "@/lib/categories";
import { supabase } from "@/lib/supabase";
import { useUser, useIsAdmin } from "@/lib/useUser";
import { invalidateTownCache, loadTown } from "@/lib/usePlaces";
import { gmapsPlace, distance } from "@/lib/geo";
import { parseBulkImport, type ImportCandidate } from "@/lib/csvParser";
import { findDuplicates } from "@/lib/duplicates";
import { IconCheck, IconDownload, IconExternal, IconUpload, IconX } from "@/components/Icons";
import type { ChangeRequestRow, PlacePatch, RequestStatus, SubmissionRow, Town } from "@/types";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false, loading: () => <div className="map-shell"><div className="map compact" /></div> });

type SectionTab = "changes" | "submissions" | "overrides" | "import" | "duplicates";
type OverrideRow = { place_id: string; patch: PlacePatch; updated_at: string };

const SAMPLE_CSV = `name,cat,lat,lng,nagar,phone,hours,address
Sri Sai Tiffin Centre,tiffin,18.3895,78.8091,Gandhi Nagar,+91 9876543210,Mo-Su 06:30-11:30,Near Ambedkar Circle
Example Medicals,pharmacy,https://www.google.com/maps/place/Sircilla/@18.3881,78.8104,17z,,24/7,Main Road`;

function downloadFile(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function AdminPage() {
  const { user, loading, configured } = useUser();
  const { admin, checked } = useIsAdmin(user);
  const [town, setTown] = useState<Town | null>(null);
  const [section, setSection] = useState<SectionTab>("changes");
  const [subFilter, setSubFilter] = useState<RequestStatus>("pending");
  const [reqFilter, setReqFilter] = useState<RequestStatus>("pending");

  const [subs, setSubs] = useState<SubmissionRow[]>([]);
  const [reqs, setReqs] = useState<ChangeRequestRow[]>([]);
  const [overrides, setOverrides] = useState<OverrideRow[]>([]);
  const [counts, setCounts] = useState({ subPending: 0, subApproved: 0, reqPending: 0, overrides: 0 });
  const [openMap, setOpenMap] = useState<string | null>(null);
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ text: string; kind: "ok" | "err" | "info" } | null>(null);

  // Bulk import state
  const [bulkText, setBulkText] = useState("");
  const [importing, setImporting] = useState(false);

  const refreshTown = useCallback(async (force = false) => {
    try {
      const t = await loadTown(force);
      setTown(t);
    } catch { /* ignore */ }
  }, []);

  const load = useCallback(async () => {
    if (!supabase || !admin) return;
    const [sRes, rRes, oRes, sp, sa, rp] = await Promise.all([
      supabase.from("submissions").select("*").eq("status", subFilter).order("created_at", { ascending: subFilter === "pending" }),
      supabase.from("change_requests").select("*").eq("status", reqFilter).order("created_at", { ascending: reqFilter === "pending" }),
      supabase.from("place_overrides").select("place_id, patch, updated_at").order("updated_at", { ascending: false }),
      supabase.from("submissions").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("submissions").select("id", { count: "exact", head: true }).eq("status", "approved"),
      supabase.from("change_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);
    setSubs((sRes.data as SubmissionRow[]) ?? []);
    setReqs((rRes.data as ChangeRequestRow[]) ?? []);
    const ovData = (oRes.data as OverrideRow[]) ?? [];
    setOverrides(ovData);
    setCounts({
      subPending: sp.count ?? 0,
      subApproved: sa.count ?? 0,
      reqPending: rp.count ?? 0,
      overrides: ovData.length,
    });
  }, [admin, subFilter, reqFilter]);

  useEffect(() => { refreshTown(false); }, [refreshTown]);
  useEffect(() => { load(); }, [load]);

  const editSub = (id: string, patch: Partial<SubmissionRow>) =>
    setSubs((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  async function decideSub(r: SubmissionRow, status: RequestStatus) {
    if (!supabase) return;
    setMsg(null);
    const { error } = await supabase.from("submissions").update({
      name: r.name.trim(),
      name_te: r.name_te?.trim() || null,
      category: r.kind === "place" ? r.category : null,
      nagar: r.nagar || null,
      address: r.address?.trim() || null,
      phone: r.phone?.trim() || null,
      hours: r.hours?.trim() || null,
      details: r.details?.trim() || null,
      lat: r.lat,
      lng: r.lng,
      status,
      admin_note: adminNotes[r.id]?.trim() || r.admin_note || null,
      reviewed_at: new Date().toISOString(),
    }).eq("id", r.id);
    if (error) { setMsg({ text: `Could not save: ${error.message}`, kind: "err" }); return; }
    invalidateTownCache();
    await refreshTown(true);
    setMsg({ text: status === "approved" ? `"${r.name}" approved and published live.` : status === "rejected" ? `"${r.name}" rejected.` : "Moved to pending.", kind: "ok" });
    load();
  }

  async function removeSub(r: SubmissionRow) {
    if (!supabase || !confirm(`Delete "${r.name}" permanently?`)) return;
    await supabase.from("submissions").delete().eq("id", r.id);
    invalidateTownCache();
    await refreshTown(true);
    load();
  }

  async function decideChange(req: ChangeRequestRow, decision: "approved" | "rejected") {
    if (!supabase) return;
    setMsg(null);

    if (decision === "approved") {
      // Merge proposed patch into existing place_overrides row so edits accumulate cleanly!
      const { data: existing } = await supabase.from("place_overrides").select("patch").eq("place_id", req.place_id).maybeSingle();
      const mergedPatch: PlacePatch = { ...(existing?.patch || {}), ...(req.changes || {}) };
      if (req.request_type === "closed") mergedPatch.status = "closed";
      if (req.request_type === "temp_closed") mergedPatch.status = "temp_closed";
      if (req.request_type === "reopen") mergedPatch.status = "open";
      if (req.request_type === "duplicate") mergedPatch.status = "duplicate";

      const { error: ovErr } = await supabase.from("place_overrides").upsert({
        place_id: req.place_id,
        patch: mergedPatch,
        updated_at: new Date().toISOString(),
      }, { onConflict: "place_id" });
      if (ovErr) { setMsg({ text: `Could not apply live override: ${ovErr.message}`, kind: "err" }); return; }
    }

    const { error } = await supabase.from("change_requests").update({
      status: decision,
      admin_note: adminNotes[req.id]?.trim() || null,
      reviewed_at: new Date().toISOString(),
    }).eq("id", req.id);
    if (error) { setMsg({ text: `Could not update request: ${error.message}`, kind: "err" }); return; }

    invalidateTownCache();
    await refreshTown(true);
    setMsg({
      text: decision === "approved"
        ? `Approved! "${req.place_name}" is updated live immediately.`
        : `Disapproved edit request for "${req.place_name}".`,
      kind: decision === "approved" ? "ok" : "info",
    });
    load();
  }

  async function revertOverride(placeId: string) {
    if (!supabase || !confirm("Revert this live override back to original source data?")) return;
    await supabase.from("place_overrides").delete().eq("place_id", placeId);
    invalidateTownCache();
    await refreshTown(true);
    setMsg({ text: `Reverted override for ${placeId}.`, kind: "info" });
    load();
  }

  // Bulk import preview + publish
  const importRows = useMemo<ImportCandidate[]>(() => parseBulkImport(bulkText), [bulkText]);
  const dupCheck = (row: ImportCandidate) => {
    if (!town || row.error) return false;
    return town.places.some((p) => distance(p, row) < 30 && p.name.toLowerCase() === row.name.toLowerCase());
  };
  const validImportRows = importRows.filter((r) => !r.error && !dupCheck(r));

  async function publishBulk() {
    if (!supabase || !validImportRows.length) return;
    setImporting(true);
    setMsg(null);
    const payload = validImportRows.map((r) => ({
      kind: r.kind,
      name: r.name.slice(0, 120),
      name_te: r.te ? r.te.slice(0, 120) : null,
      category: r.kind === "place" ? r.cat : null,
      nagar: r.nagar ? r.nagar.slice(0, 80) : null,
      address: r.address ? r.address.slice(0, 240) : null,
      phone: r.phone ? r.phone.slice(0, 40) : null,
      hours: r.hours ? r.hours.slice(0, 160) : null,
      source_url: r.sourceUrl ? r.sourceUrl.slice(0, 500) : null,
      submitted_by: user?.id ?? null,
      lat: r.lat,
      lng: r.lng,
      status: "approved",
      reviewed_at: new Date().toISOString(),
    }));
    const CHUNK = 100;
    let inserted = 0;
    for (let i = 0; i < payload.length; i += CHUNK) {
      const slice = payload.slice(i, i + CHUNK);
      setMsg({ text: `Publishing ${inserted} / ${payload.length}...`, kind: "info" });
      const { error } = await supabase.from("submissions").insert(slice);
      if (error) {
        setImporting(false);
        setMsg({ text: `Published ${inserted} of ${payload.length}, then stopped: ${error.message}`, kind: "err" });
        if (inserted > 0) { invalidateTownCache(); await refreshTown(true); load(); }
        return;
      }
      inserted += slice.length;
    }
    setImporting(false);
    invalidateTownCache();
    await refreshTown(true);
    setBulkText("");
    setMsg({ text: `Published ${inserted} places live immediately!`, kind: "ok" });
    load();
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setBulkText(String(reader.result || ""));
    reader.readAsText(f);
    e.target.value = "";
  }

  const dupPairs = useMemo(() => (town && section === "duplicates" ? findDuplicates(town.places) : []), [town, section]);

  async function markDuplicate(dupId: string, keepId: string, dupName: string) {
    if (!supabase) return;
    const { error } = await supabase.from("place_overrides").upsert({
      place_id: dupId,
      patch: { status: "duplicate", duplicate_of: keepId },
      updated_at: new Date().toISOString(),
    }, { onConflict: "place_id" });
    if (error) { setMsg({ text: error.message, kind: "err" }); return; }
    invalidateTownCache();
    await refreshTown(true);
    setMsg({ text: `Marked "${dupName}" as duplicate.`, kind: "ok" });
    load();
  }

  async function exportApproved(format: "json" | "csv") {
    if (!supabase) return;
    const { data } = await supabase.from("public_places").select("*").limit(5000);
    const rows = (data ?? []) as any[];
    if (format === "json") {
      downloadFile("thovva-approved-places.json", JSON.stringify({ places: rows, overrides }, null, 2), "application/json");
    } else {
      const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const head = "kind,name,te,cat,lat,lng,nagar,hours,address,phone";
      const lines = rows.map((r) => [r.kind, r.name, r.name_te, r.category, r.lat, r.lng, r.nagar, r.hours, r.address, r.phone].map(esc).join(","));
      downloadFile("thovva-approved-places.csv", [head, ...lines].join("\n"), "text/csv");
    }
  }

  if (!configured) return <div className="section"><p className="msg info">Connect Supabase first (README, step 4).</p></div>;
  if (loading || !checked) return <div className="section"><p className="muted">Loading...</p></div>;
  if (!user) return (
    <div className="section">
      <h1 className="section-title">Admin Moderation</h1>
      <p className="muted" style={{ marginTop: "0.4rem" }}>Sign in with your admin account to review submissions, change requests, and bulk imports.</p>
      <div className="actions"><Link className="btn primary" href="/login?next=/admin">Sign in</Link></div>
    </div>
  );
  if (!admin) return <div className="section"><p className="msg err">This account is not an admin. Add your user ID to the <code>admins</code> table in Supabase, then reload.</p></div>;

  return (
    <div className="section">
      <div className="section-head">
        <div>
          <h1 className="section-title" style={{ fontSize: "clamp(1.7rem, 3.2vw, 2.2rem)" }}>Moderation Hub</h1>
          <p className="section-sub">Approve or disapprove community changes, add locations in bulk, and manage duplicates — live without redeploying.</p>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className={`kpi-num${counts.reqPending > 0 ? " alert" : ""}`}>{counts.reqPending}</div>
          <div className="kpi-label">Pending edit requests</div>
        </div>
        <div className="kpi-card">
          <div className={`kpi-num${counts.subPending > 0 ? " alert" : ""}`}>{counts.subPending}</div>
          <div className="kpi-label">Pending new places</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-num">{counts.overrides}</div>
          <div className="kpi-label">Live overrides applied</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-num">{counts.subApproved}</div>
          <div className="kpi-label">Community places live</div>
        </div>
      </div>

      <div className="tabs">
        <button className={`tab${section === "changes" ? " active" : ""}`} onClick={() => setSection("changes")}>
          Change requests {counts.reqPending > 0 && <span className="tab-badge">{counts.reqPending}</span>}
        </button>
        <button className={`tab${section === "submissions" ? " active" : ""}`} onClick={() => setSection("submissions")}>
          New places {counts.subPending > 0 && <span className="tab-badge">{counts.subPending}</span>}
        </button>
        <button className={`tab${section === "overrides" ? " active" : ""}`} onClick={() => setSection("overrides")}>
          Live overrides ({counts.overrides})
        </button>
        <button className={`tab${section === "import" ? " active" : ""}`} onClick={() => setSection("import")}>
          <IconUpload size={14} /> Bulk import
        </button>
        <button className={`tab${section === "duplicates" ? " active" : ""}`} onClick={() => setSection("duplicates")}>
          Duplicates &amp; export
        </button>
      </div>

      {msg && <p className={`msg ${msg.kind}`} style={{ marginBottom: "1rem" }} role="status">{msg.text}</p>}

      {/* 1. CHANGE REQUESTS */}
      {section === "changes" && (
        <div>
          <div className="filter-line" style={{ marginBottom: "1rem" }}>
            {(["pending", "approved", "rejected"] as RequestStatus[]).map((s) => (
              <button key={s} className={`btn quiet sm${reqFilter === s ? " on" : ""}`} onClick={() => setReqFilter(s)}>
                {s[0].toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>

          {reqs.length === 0 && <p className="msg info">No {reqFilter} change requests.</p>}

          {reqs.map((r) => {
            const current = town?.places.find((p) => p.id === r.place_id);
            const entries = Object.entries(r.changes || {}).filter(([, v]) => v !== undefined);
            const pinChanged = typeof r.changes?.lat === "number" && typeof r.changes?.lng === "number";
            return (
              <article className="admin-card" key={r.id}>
                <div className="admin-card-head">
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                      <Link href={`/p/${r.place_id}`} style={{ fontWeight: 700, fontSize: "1.08rem", textDecoration: "none" }}>{r.place_name}</Link>
                      <span className={`tag${r.request_type === "closed" ? " danger" : r.request_type === "temp_closed" ? " warn" : " community"}`}>
                        {r.request_type.replace("_", " ")}
                      </span>
                    </div>
                    <p className="muted" style={{ fontSize: "0.84rem", marginTop: "0.2rem" }}>
                      Sent {new Date(r.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                      {r.contact ? ` · Contact: ${r.contact}` : ""}
                    </p>
                  </div>
                  <a className="btn quiet sm" target="_blank" rel="noopener noreferrer" href={current ? gmapsPlace(current) : "#"}>
                    <IconExternal size={13} /> Google Maps
                  </a>
                </div>

                {entries.length > 0 && (
                  <div style={{ overflowX: "auto" }}>
                    <table className="diff-table">
                      <thead><tr><th>Field</th><th>Current</th><th>Proposed</th></tr></thead>
                      <tbody>
                        {entries.map(([k, v]) => {
                          const curVal = current ? String((current as any)[k] ?? "—") : "—";
                          return (
                            <tr key={k}>
                              <td><b>{k}</b></td>
                              <td className="diff-old">{curVal}</td>
                              <td className="diff-new">{String(v || "(cleared)")}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {r.note && <p className="msg info"><b>User note:</b> {r.note}</p>}

                {pinChanged && current && (
                  <div>
                    <p className="muted" style={{ fontSize: "0.82rem", marginBottom: "0.35rem" }}>Pin comparison: grey = current, red = proposed</p>
                    <MapView
                      center={{ lat: r.changes.lat!, lng: r.changes.lng! }}
                      zoom={17}
                      compact
                      fitPins
                      pins={[
                        { id: "old", lat: current.lat, lng: current.lng, label: "Current pin", kind: "old" },
                        { id: "new", lat: r.changes.lat!, lng: r.changes.lng!, label: "Proposed pin" },
                      ]}
                    />
                  </div>
                )}

                {reqFilter === "pending" && (
                  <>
                    <div className="field">
                      <label htmlFor={`note-${r.id}`}>Admin note (optional, visible to signed-in submitter)</label>
                      <input
                        id={`note-${r.id}`}
                        className="input"
                        value={adminNotes[r.id] ?? ""}
                        onChange={(e) => setAdminNotes((m) => ({ ...m, [r.id]: e.target.value }))}
                        placeholder="e.g. Verified by phone call"
                      />
                    </div>
                    <div className="actions" style={{ margin: 0 }}>
                      <button className="btn ok" onClick={() => decideChange(r, "approved")}><IconCheck size={15} /> Approve &amp; apply live</button>
                      <button className="btn danger" onClick={() => decideChange(r, "rejected")}><IconX size={15} /> Disapprove</button>
                    </div>
                  </>
                )}
                {r.admin_note && reqFilter !== "pending" && <p className="muted" style={{ fontSize: "0.86rem" }}><b>Admin note:</b> {r.admin_note}</p>}
              </article>
            );
          })}
        </div>
      )}

      {/* 2. NEW PLACE SUBMISSIONS */}
      {section === "submissions" && (
        <div>
          <div className="filter-line" style={{ marginBottom: "1rem" }}>
            {(["pending", "approved", "rejected"] as RequestStatus[]).map((t) => (
              <button key={t} className={`btn quiet sm${subFilter === t ? " on" : ""}`} onClick={() => { setSubFilter(t); setOpenMap(null); }}>
                {t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>

          {subs.length === 0 && <p className="msg info">No {subFilter} submissions.</p>}

          {subs.map((r) => (
            <article className="admin-card" key={r.id}>
              <div className="admin-card-head">
                <p className="muted" style={{ fontSize: "0.86rem" }}>
                  <b style={{ color: "var(--text)" }}>{r.kind.toUpperCase()}</b> · Sent {new Date(r.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  {r.contact ? ` · Contact: ${r.contact}` : ""}
                </p>
                <div className="filter-line">
                  <a className="btn quiet sm" target="_blank" rel="noopener noreferrer" href={r.source_url || gmapsPlace(r)}>
                    <IconExternal size={13} /> Check GMaps
                  </a>
                  <button className="btn quiet sm" onClick={() => setOpenMap(openMap === r.id ? null : r.id)}>
                    {openMap === r.id ? "Hide map" : "Adjust pin"}
                  </button>
                </div>
              </div>

              <div className="form-row">
                <div className="field"><label>Name</label><input className="input" value={r.name} onChange={(e) => editSub(r.id, { name: e.target.value })} /></div>
                <div className="field"><label>Telugu name</label><input className="input te" value={r.name_te ?? ""} onChange={(e) => editSub(r.id, { name_te: e.target.value })} /></div>
                {r.kind === "place" && (
                  <div className="field"><label>Category</label>
                    <select className="input" value={r.category ?? ""} onChange={(e) => editSub(r.id, { category: e.target.value })}>
                      <option value="">Choose</option>
                      {PARENTS.map((p) => <optgroup key={p.id} label={p.name}>{p.children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
                    </select>
                  </div>
                )}
                {r.kind === "place" && (
                  <div className="field"><label>Nagar</label>
                    <select className="input" value={r.nagar ?? ""} onChange={(e) => editSub(r.id, { nagar: e.target.value || null })}>
                      <option value="">Auto by pin</option>
                      {town?.nagars.map((n) => <option key={n.slug} value={n.slug}>{n.name}</option>)}
                    </select>
                  </div>
                )}
                <div className="field"><label>Address</label><input className="input" value={r.address ?? ""} onChange={(e) => editSub(r.id, { address: e.target.value })} /></div>
                {r.kind === "place" && <div className="field"><label>Phone</label><input className="input" value={r.phone ?? ""} onChange={(e) => editSub(r.id, { phone: e.target.value })} /></div>}
                {r.kind === "place" && <div className="field"><label>Hours</label><input className="input" value={r.hours ?? ""} onChange={(e) => editSub(r.id, { hours: e.target.value })} /></div>}
                <div className="field"><label>Lat</label><input className="input" type="number" step="any" value={r.lat} onChange={(e) => editSub(r.id, { lat: parseFloat(e.target.value) })} /></div>
                <div className="field"><label>Lng</label><input className="input" type="number" step="any" value={r.lng} onChange={(e) => editSub(r.id, { lng: parseFloat(e.target.value) })} /></div>
              </div>

              {r.details && <p className="msg info"><b>Details:</b> {r.details}</p>}

              <div className="field">
                <label>Admin note (optional)</label>
                <input
                  className="input"
                  value={adminNotes[r.id] ?? r.admin_note ?? ""}
                  onChange={(e) => setAdminNotes((m) => ({ ...m, [r.id]: e.target.value }))}
                  placeholder="Optional reason shown to submitter"
                />
              </div>

              <div className="actions" style={{ margin: 0 }}>
                <button className="btn ok" onClick={() => decideSub(r, "approved")}>
                  <IconCheck size={15} /> {subFilter === "approved" ? "Save changes" : "Approve & publish"}
                </button>
                {subFilter !== "rejected" && <button className="btn danger" onClick={() => decideSub(r, "rejected")}><IconX size={15} /> Reject</button>}
                {subFilter !== "pending" && <button className="btn quiet" onClick={() => decideSub(r, "pending")}>Move to pending</button>}
                <button className="btn quiet" onClick={() => removeSub(r)}>Delete</button>
              </div>

              {openMap === r.id && (
                <MapView
                  center={r}
                  zoom={18}
                  compact
                  pins={[{ id: r.id, lat: r.lat, lng: r.lng, label: r.name }]}
                  onPick={(p) => editSub(r.id, p)}
                  ariaLabel="Tap to adjust pin"
                />
              )}
            </article>
          ))}
        </div>
      )}

      {/* 3. LIVE OVERRIDES */}
      {section === "overrides" && (
        <div>
          {overrides.length === 0 ? (
            <p className="msg info">No live overrides yet. Whenever you approve a change request, it appears here and updates the site immediately.</p>
          ) : (
            overrides.map((o) => {
              const p = town?.places.find((x) => x.id === o.place_id);
              return (
                <article className="admin-card" key={o.place_id}>
                  <div className="admin-card-head">
                    <div>
                      <Link href={`/p/${o.place_id}`} style={{ fontWeight: 700, textDecoration: "none" }}>{p?.name ?? o.place_id}</Link>
                      <p className="muted" style={{ fontSize: "0.82rem" }}>Updated {new Date(o.updated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
                    </div>
                    <button className="btn danger sm" onClick={() => revertOverride(o.place_id)}>Revert override</button>
                  </div>
                  <pre style={{ margin: 0, fontSize: "0.82rem", overflowX: "auto", background: "var(--bg)", padding: "0.7rem", borderRadius: 8, border: "1px solid var(--rule)" }}>
                    {JSON.stringify(o.patch, null, 2)}
                  </pre>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* 4. BULK IMPORT (CSV / TSV / Google Maps links / Overture GeoJSON!) */}
      {section === "import" && (
        <div className="card form">
          <div>
            <h2 className="section-title" style={{ fontSize: "1.35rem" }}>Bulk Add Places Dynamically</h2>
            <p className="muted" style={{ fontSize: "0.92rem", marginTop: "0.25rem" }}>
              Add dozens or hundreds of places straight to your live site without rebuilding. Paste CSV rows, Excel copy-paste, Google Maps share links, OR upload an <b>Overture Maps GeoJSON</b> file exported from <a href="https://explore.overturemaps.org" target="_blank" rel="noopener noreferrer">explore.overturemaps.org</a>.
            </p>
          </div>

          <div className="filter-line">
            <label className="btn quiet sm" style={{ cursor: "pointer" }}>
              <IconUpload size={14} /> Upload .csv / .geojson / .geojsonseq
              <input type="file" accept=".csv,.tsv,.txt,.geojson,.geojsonseq,.json" hidden onChange={handleFileUpload} />
            </label>
            <button type="button" className="btn quiet sm" onClick={() => setBulkText(SAMPLE_CSV)}>Load example CSV</button>
          </div>

          <div className="field">
            <label htmlFor="bulk-in">Paste CSV, TSV, or GeoJSON</label>
            <textarea
              id="bulk-in"
              className="input"
              style={{ minHeight: "10rem", fontFamily: "ui-monospace, monospace", fontSize: "0.84rem" }}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"name,cat,lat,lng,nagar,phone,hours,address\nOR paste: Place Name, tiffin, https://google.com/maps/place/..."}
            />
          </div>

          {importRows.length > 0 && (
            <>
              <div className="count-bar">
                <span>
                  Parsed <b>{importRows.length}</b> rows · <b style={{ color: "var(--ok)" }}>{validImportRows.length} ready to publish</b> · {importRows.filter((r) => r.error).length} invalid
                </span>
                <button className="btn ok" disabled={!validImportRows.length || importing} onClick={publishBulk}>
                  <IconCheck size={15} /> {importing ? "Publishing..." : `Publish ${validImportRows.length} places live`}
                </button>
              </div>
              <div className="preview-table-wrap">
                <table className="preview-table">
                  <thead><tr><th>Status</th><th>Name</th><th>Category</th><th>Lat, Lng</th><th>Nagar</th><th>Phone</th></tr></thead>
                  <tbody>
                    {importRows.slice(0, 100).map((r, i) => {
                      const isDup = dupCheck(r);
                      return (
                        <tr key={i} className={r.error ? "bad" : ""}>
                          <td>{r.error ? <span className="tag danger">{r.error}</span> : isDup ? <span className="tag warn">Already exists</span> : <span className="tag verified">Ready</span>}</td>
                          <td><b>{r.name}</b></td>
                          <td>{r.kind === "place" ? (childById(r.cat)?.name ?? r.cat) : r.kind}</td>
                          <td>{Number.isFinite(r.lat) ? `${r.lat.toFixed(4)}, ${r.lng.toFixed(4)}` : "—"}</td>
                          <td>{r.nagar || "—"}</td>
                          <td>{r.phone || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {importRows.length > 100 && (
                <p className="muted" style={{ fontSize: "0.85rem" }}>
                  Showing first 100 rows in preview — clicking Publish imports all <b>{validImportRows.length}</b> valid rows in safe batches of 100.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {/* 5. DUPLICATE FINDER & EXPORT */}
      {section === "duplicates" && (
        <div style={{ display: "grid", gap: "1.4rem" }}>
          <div className="card">
            <h2 className="section-title" style={{ fontSize: "1.3rem" }}>Export live community data</h2>
            <p className="muted" style={{ fontSize: "0.9rem", margin: "0.3rem 0 0.8rem" }}>
              Download all approved community places and overrides to back up or sync into <code>manual/places.csv</code>.
            </p>
            <div className="actions" style={{ margin: 0 }}>
              <button className="btn quiet" onClick={() => exportApproved("csv")}><IconDownload size={15} /> Download CSV</button>
              <button className="btn quiet" onClick={() => exportApproved("json")}><IconDownload size={15} /> Download JSON</button>
            </div>
          </div>

          <div className="card">
            <h2 className="section-title" style={{ fontSize: "1.3rem", marginBottom: "0.35rem" }}>Possible duplicates ({dupPairs.length})</h2>
            <p className="muted" style={{ fontSize: "0.9rem", marginBottom: "1rem" }}>
              Places within 120 m that share similar names or exact category proximity.
            </p>
            {dupPairs.length === 0 ? (
              <p className="msg ok">No likely duplicates detected right now.</p>
            ) : (
              <div style={{ display: "grid", gap: "0.75rem" }}>
                {dupPairs.map(({ a, b, meters }) => (
                  <div key={`${a.id}-${b.id}`} style={{ border: "1px solid var(--rule)", borderRadius: 10, padding: "0.85rem", display: "grid", gap: "0.55rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                      <span><b>{a.name}</b> <span className="muted">({a.source})</span> vs <b>{b.name}</b> <span className="muted">({b.source})</span></span>
                      <span className="tag warn">{meters} m apart</span>
                    </div>
                    <div className="actions" style={{ margin: 0 }}>
                      <button className="btn quiet sm" onClick={() => markDuplicate(b.id, a.id, b.name)}>Keep &ldquo;{a.name}&rdquo;</button>
                      <button className="btn quiet sm" onClick={() => markDuplicate(a.id, b.id, a.name)}>Keep &ldquo;{b.name}&rdquo;</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
