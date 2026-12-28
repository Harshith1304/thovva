"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useUser } from "@/lib/useUser";
import { useTown } from "@/lib/usePlaces";
import { childById } from "@/lib/categories";

type Row = { place_id: string; at: string };

export default function MePage() {
  const { user, loading, configured } = useUser();
  const town = useTown();
  const [saved, setSaved] = useState<Row[]>([]);
  const [visited, setVisited] = useState<Row[]>([]);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    const s = await supabase.from("saved_places").select("place_id, created_at").order("created_at", { ascending: false });
    const v = await supabase.from("visited_places").select("place_id, visited_at").order("visited_at", { ascending: false });
    setSaved((s.data ?? []).map((r: any) => ({ place_id: r.place_id, at: r.created_at })));
    setVisited((v.data ?? []).map((r: any) => ({ place_id: r.place_id, at: r.visited_at })));
  }, [user]);
  useEffect(() => { load(); }, [load]);

  async function remove(table: "saved_places" | "visited_places", id: string) { await supabase?.from(table).delete().eq("place_id", id); load(); }

  if (!configured) return <p className="msg" style={{ marginTop: "2rem" }}>Accounts are not switched on yet.</p>;
  if (loading) return <p style={{ paddingTop: "2rem" }}>Loading</p>;
  if (!user) return <div className="section"><p>Sign in to see your saved and visited places.</p><div className="actions"><Link className="btn" href="/login?next=/me">Sign in</Link></div></div>;

  const List = ({ rows, table, empty }: { rows: Row[]; table: "saved_places" | "visited_places"; empty: string }) => rows.length === 0 ? <p className="muted">{empty}</p> : (
    <div>{rows.map((r) => {
      const p = town?.places.find((x) => x.id === r.place_id);
      return (
        <div className="row" key={r.place_id}>
          <Link href={`/p/${r.place_id}`} style={{ color: "inherit", textDecoration: "none" }}><div className="row-name">{p?.name ?? r.place_id}</div><div className="row-meta"><span>{p ? childById(p.cat)?.name : ""}</span></div></Link>
          <div className="row-side"><button className="icon-btn" onClick={() => remove(table, r.place_id)}>Remove</button></div>
        </div>
      );
    })}</div>
  );

  return (
    <>
      <section className="section"><h2 className="section-title">Saved</h2><List rows={saved} table="saved_places" empty="Nothing saved yet. Use Save on any place." /></section>
      <section className="section"><h2 className="section-title">Visited</h2><List rows={visited} table="visited_places" empty="No visits marked yet." /></section>
    </>
  );
}
