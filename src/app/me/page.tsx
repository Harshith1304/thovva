"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useUser } from "@/lib/useUser";
import { useTown } from "@/lib/usePlaces";
import { childById } from "@/lib/categories";
import type { ChangeRequestRow, SubmissionRow } from "@/types";

type Row = { place_id: string; at: string };
type Tab = "saved" | "visited" | "submissions" | "edits";

const STATUS_TAG: Record<string, string> = {
  pending: "tag warn",
  approved: "tag verified",
  rejected: "tag danger",
};

export default function MePage() {
  const { user, loading, configured } = useUser();
  const town = useTown();
  const [tab, setTab] = useState<Tab>("saved");
  const [saved, setSaved] = useState<Row[]>([]);
  const [visited, setVisited] = useState<Row[]>([]);
  const [subs, setSubs] = useState<SubmissionRow[]>([]);
  const [edits, setEdits] = useState<ChangeRequestRow[]>([]);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    const [s, v, sb, ed] = await Promise.all([
      supabase.from("saved_places").select("place_id, created_at").order("created_at", { ascending: false }),
      supabase.from("visited_places").select("place_id, visited_at").order("visited_at", { ascending: false }),
      supabase.from("submissions").select("*").eq("submitted_by", user.id).order("created_at", { ascending: false }),
      supabase.from("change_requests").select("*").eq("submitted_by", user.id).order("created_at", { ascending: false }),
    ]);
    setSaved((s.data ?? []).map((r: any) => ({ place_id: r.place_id, at: r.created_at })));
    setVisited((v.data ?? []).map((r: any) => ({ place_id: r.place_id, at: r.visited_at })));
    setSubs((sb.data as SubmissionRow[]) ?? []);
    setEdits((ed.data as ChangeRequestRow[]) ?? []);
  }, [user]);
  useEffect(() => { load(); }, [load]);

  async function remove(table: "saved_places" | "visited_places", id: string) {
    await supabase?.from(table).delete().eq("place_id", id);
    load();
  }

  if (!configured) return <div className="section"><p className="msg info">Accounts are not switched on yet.</p></div>;
  if (loading) return <div className="section"><p className="muted">Loading...</p></div>;
  if (!user) return (
    <div className="section">
      <h1 className="section-title">Your activity</h1>
      <p className="muted" style={{ marginTop: "0.4rem" }}>Sign in to view saved places, visited history, and track your edit requests.</p>
      <div className="actions"><Link className="btn primary" href="/login?next=/me">Sign in</Link></div>
    </div>
  );

  const PlaceList = ({ rows, table, empty }: { rows: Row[]; table: "saved_places" | "visited_places"; empty: string }) =>
    rows.length === 0 ? <p className="msg info">{empty}</p> : (
      <div className="place-list">
        {rows.map((r) => {
          const p = town?.places.find((x) => x.id === r.place_id);
          return (
            <div className="place-card" key={r.place_id} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
              <Link href={`/p/${r.place_id}`} style={{ color: "inherit", textDecoration: "none" }}>
                <div className="row-name">{p?.name ?? r.place_id}</div>
                <div className="row-meta"><span>{p ? childById(p.cat)?.name : ""}</span></div>
              </Link>
              <button className="icon-btn" onClick={() => remove(table, r.place_id)}>Remove</button>
            </div>
          );
        })}
      </div>
    );

  return (
    <div className="section">
      <div className="section-head">
        <div>
          <h1 className="section-title">Your Sircilla</h1>
          <p className="section-sub">Track saved spots, visited places, and the status of your contributions.</p>
        </div>
      </div>

      <div className="tabs">
        <button className={`tab${tab === "saved" ? " active" : ""}`} onClick={() => setTab("saved")}>Saved ({saved.length})</button>
        <button className={`tab${tab === "visited" ? " active" : ""}`} onClick={() => setTab("visited")}>Visited ({visited.length})</button>
        <button className={`tab${tab === "submissions" ? " active" : ""}`} onClick={() => setTab("submissions")}>Added places ({subs.length})</button>
        <button className={`tab${tab === "edits" ? " active" : ""}`} onClick={() => setTab("edits")}>Edit requests ({edits.length})</button>
      </div>

      {tab === "saved" && <PlaceList rows={saved} table="saved_places" empty="Nothing saved yet. Tap Save on any place." />}
      {tab === "visited" && <PlaceList rows={visited} table="visited_places" empty="No visits marked yet." />}

      {tab === "submissions" && (
        subs.length === 0 ? <p className="msg info">You have not added any places yet. <Link href="/add">Add one</Link>.</p> : (
          <div className="place-list">
            {subs.map((s) => (
              <div className="admin-card" key={s.id} style={{ marginBottom: 0 }}>
                <div className="admin-card-head">
                  <div>
                    <div className="row-name">{s.name}</div>
                    <div className="row-meta">
                      <span>{s.kind}</span>
                      <span>· {new Date(s.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}</span>
                    </div>
                  </div>
                  <span className={STATUS_TAG[s.status]}>{s.status}</span>
                </div>
                {s.admin_note && <p className="msg info"><b>Admin note:</b> {s.admin_note}</p>}
                {s.status === "approved" && s.kind === "place" && (
                  <Link href={`/p/s-${s.id}`} className="btn quiet sm" style={{ width: "fit-content" }}>Open live page</Link>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {tab === "edits" && (
        edits.length === 0 ? <p className="msg info">No edit requests submitted yet. Open any place and tap &ldquo;Suggest edit&rdquo;.</p> : (
          <div className="place-list">
            {edits.map((e) => (
              <div className="admin-card" key={e.id} style={{ marginBottom: 0 }}>
                <div className="admin-card-head">
                  <div>
                    <Link href={`/p/${e.place_id}`} className="row-name" style={{ textDecoration: "none" }}>{e.place_name}</Link>
                    <div className="row-meta">
                      <span>Type: {e.request_type.replace("_", " ")}</span>
                      <span>· {new Date(e.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}</span>
                    </div>
                  </div>
                  <span className={STATUS_TAG[e.status]}>{e.status}</span>
                </div>
                {e.note && <p className="muted" style={{ fontSize: "0.9rem" }}>{e.note}</p>}
                {e.admin_note && <p className="msg info"><b>Admin note:</b> {e.admin_note}</p>}
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
