"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useUser } from "@/lib/useUser";
import { gmapsPlace } from "@/lib/geo";
import { makeSnapshot, type SnapshotInput } from "@/lib/snapshot";

export default function PlaceActions({ id, name, lat, lng, snap }: { id: string; name: string; lat: number; lng: number; snap: Omit<SnapshotInput, "url"> }) {
  const { user } = useUser();
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [visited, setVisited] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!supabase || !user) { setSaved(false); setVisited(false); return; }
    supabase.from("saved_places").select("place_id").eq("place_id", id).then(({ data }) => setSaved(Boolean(data?.length)));
    supabase.from("visited_places").select("place_id").eq("place_id", id).then(({ data }) => setVisited(Boolean(data?.length)));
  }, [user, id]);

  async function toggle(table: "saved_places" | "visited_places", on: boolean, setOn: (v: boolean) => void) {
    if (!supabase) { setNote("Accounts are not switched on for this site yet."); return; }
    if (!user) { router.push(`/login?next=/p/${id}`); return; }
    const { error } = on ? await supabase.from(table).delete().eq("place_id", id) : await supabase.from(table).insert({ place_id: id });
    if (error) setNote("That did not save. Try again."); else setOn(!on);
  }

  async function share() {
    const url = `${location.origin}/p/${id}`;
    try {
      if (navigator.share) await navigator.share({ title: name, text: `${name}, Sircilla`, url });
      else { await navigator.clipboard.writeText(url); setNote("Link copied."); }
    } catch { /* cancelled */ }
  }

  async function snapshot() {
    setNote("Making the image");
    try {
      const blob = await makeSnapshot({ ...snap, url: `${location.origin}/p/${id}` });
      const file = new File([blob], `thovva-${id}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); setNote(""); return; } catch { /* cancelled, fall through to download */ } }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `thovva-${id}.png`; document.body.appendChild(a); a.click(); a.remove();
      setNote("Image saved to your downloads.");
    } catch { setNote("Could not make the image. Check your connection and try again."); }
  }

  return (
    <>
      <div className="actions">
        <button className={`btn quiet${saved ? " on" : ""}`} aria-pressed={saved} onClick={() => toggle("saved_places", saved, setSaved)}>{saved ? "Saved" : "Save"}</button>
        <button className={`btn quiet${visited ? " on" : ""}`} aria-pressed={visited} onClick={() => toggle("visited_places", visited, setVisited)}>{visited ? "Visited" : "Mark as visited"}</button>
        <button className="btn quiet" onClick={share}>Share link</button>
        <button className="btn quiet" onClick={snapshot}>Save as image</button>
        <a className="btn" target="_blank" rel="noopener noreferrer" href={gmapsPlace({ lat, lng })}>Open in Google Maps</a>
      </div>
      {note && <p className="msg" role="status">{note}</p>}
    </>
  );
}
