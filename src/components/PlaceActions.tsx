"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useUser } from "@/lib/useUser";
import { gmapsPlace } from "@/lib/geo";
import { makeSnapshot, type SnapshotInput } from "@/lib/snapshot";
import SuggestEditModal from "./SuggestEditModal";
import { IconBookmark, IconCheck, IconCheckCircle, IconDownload, IconEdit, IconExternal, IconShare } from "./Icons";
import type { Place } from "@/types";

export default function PlaceActions({
  place,
  snap,
}: {
  place: Place;
  snap: Omit<SnapshotInput, "url">;
}) {
  const { user } = useUser();
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [visited, setVisited] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [confirmCount, setConfirmCount] = useState(place.confirmedCount ?? 0);
  const [editOpen, setEditOpen] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!supabase || !user) { setSaved(false); setVisited(false); setConfirmed(false); return; }
    supabase.from("saved_places").select("place_id").eq("place_id", place.id).then(({ data }) => setSaved(Boolean(data?.length)));
    supabase.from("visited_places").select("place_id").eq("place_id", place.id).then(({ data }) => setVisited(Boolean(data?.length)));
    supabase.from("place_confirmations").select("place_id").eq("place_id", place.id).eq("user_id", user.id).then(({ data }) => setConfirmed(Boolean(data?.length)));
  }, [user, place.id]);

  async function toggle(table: "saved_places" | "visited_places", on: boolean, setOn: (v: boolean) => void) {
    if (!supabase) { setNote("Accounts are not switched on for this site yet."); return; }
    if (!user) { router.push(`/login?next=/p/${place.id}`); return; }
    const { error } = on
      ? await supabase.from(table).delete().eq("place_id", place.id)
      : await supabase.from(table).insert({ place_id: place.id });
    if (error) setNote("That did not save. Try again.");
    else setOn(!on);
  }

  async function toggleConfirm() {
    if (!supabase) { setNote("Accounts are not switched on for this site yet."); return; }
    if (!user) { router.push(`/login?next=/p/${place.id}`); return; }
    if (confirmed) {
      const { error } = await supabase.from("place_confirmations").delete().eq("place_id", place.id).eq("user_id", user.id);
      if (!error) { setConfirmed(false); setConfirmCount((c) => Math.max(0, c - 1)); }
    } else {
      const { error } = await supabase.from("place_confirmations").insert({ place_id: place.id, user_id: user.id });
      if (!error) { setConfirmed(true); setConfirmCount((c) => c + 1); setNote("Thanks for verifying this place!"); }
    }
  }

  async function share() {
    const url = `${location.origin}/p/${place.id}`;
    try {
      if (navigator.share) await navigator.share({ title: place.name, text: `${place.name}, Sircilla`, url });
      else { await navigator.clipboard.writeText(url); setNote("Link copied to clipboard."); }
    } catch { /* cancelled */ }
  }

  async function snapshot() {
    setNote("Generating share image...");
    try {
      const blob = await makeSnapshot({ ...snap, url: `${location.origin}/p/${place.id}` });
      const file = new File([blob], `thovva-${place.id}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: place.name }); setNote(""); return; } catch { /* fall through */ }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `thovva-${place.id}.png`; document.body.appendChild(a); a.click(); a.remove();
      setNote("Share image saved to your downloads.");
    } catch {
      setNote("Could not make the image. Check your connection and try again.");
    }
  }

  return (
    <>
      <div className="actions">
        <a className="btn primary" target="_blank" rel="noopener noreferrer" href={gmapsPlace({ lat: place.lat, lng: place.lng })}>
          <IconExternal size={15} /> Google Maps
        </a>
        <button className="btn" onClick={() => setEditOpen(true)}>
          <IconEdit size={15} /> Suggest edit
        </button>
        <button className={`btn quiet${saved ? " on" : ""}`} aria-pressed={saved} onClick={() => toggle("saved_places", saved, setSaved)}>
          <IconBookmark size={15} /> {saved ? "Saved" : "Save"}
        </button>
        <button className={`btn quiet${visited ? " on" : ""}`} aria-pressed={visited} onClick={() => toggle("visited_places", visited, setVisited)}>
          <IconCheck size={15} /> {visited ? "Visited" : "Visited?"}
        </button>
        <button className={`btn quiet${confirmed ? " on" : ""}`} aria-pressed={confirmed} onClick={toggleConfirm}>
          <IconCheckCircle size={15} /> {confirmed ? "Verified" : "Verify info"}{confirmCount > 0 ? ` (${confirmCount})` : ""}
        </button>
        <button className="btn quiet" onClick={share}><IconShare size={15} /> Share</button>
        <button className="btn quiet" onClick={snapshot}><IconDownload size={15} /> Image</button>
      </div>
      {note && <p className="msg info" role="status">{note}</p>}
      {editOpen && <SuggestEditModal place={place} onClose={() => setEditOpen(false)} />}
    </>
  );
}
