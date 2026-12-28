"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { displayName, useUser } from "@/lib/useUser";
import { gmapsPlace } from "@/lib/geo";

type Review = { id: string; user_id: string; author: string; rating: number; body: string; created_at: string; review_votes: { user_id: string; value: number }[] };

export default function ReviewSection({ placeId, lat, lng }: { placeId: string; lat: number; lng: number }) {
  const { user, configured } = useUser();
  const [list, setList] = useState<Review[]>([]);
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.from("reviews").select("*, review_votes(user_id, value)").eq("place_id", placeId).order("created_at", { ascending: false });
    setList((data as Review[]) ?? []);
  }, [placeId]);
  useEffect(() => { load(); }, [load]);

  const score = (r: Review) => r.review_votes.reduce((s, v) => s + v.value, 0);
  const sorted = [...list].sort((a, b) => score(b) - score(a) || +new Date(b.created_at) - +new Date(a.created_at));
  const avg = list.length ? (list.reduce((s, r) => s + r.rating, 0) / list.length).toFixed(1) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !user) return;
    if (body.trim().length < 10) { setMsg("Write at least 10 characters so the review helps someone."); return; }
    setBusy(true); setMsg("");
    const { error } = await supabase.from("reviews").upsert({ place_id: placeId, user_id: user.id, author: displayName(user), rating, body: body.trim() }, { onConflict: "place_id,user_id" });
    setBusy(false);
    if (error) setMsg("Could not post your review. Try again."); else { setBody(""); setMsg("Review posted."); load(); }
  }

  async function vote(r: Review, value: 1 | -1) {
    if (!supabase || !user) return;
    const mine = r.review_votes.find((v) => v.user_id === user.id);
    if (mine?.value === value) await supabase.from("review_votes").delete().eq("review_id", r.id).eq("user_id", user.id);
    else await supabase.from("review_votes").upsert({ review_id: r.id, user_id: user.id, value }, { onConflict: "review_id,user_id" });
    load();
  }

  async function remove(r: Review) { await supabase?.from("reviews").delete().eq("id", r.id); load(); }

  return (
    <div>
      <p className="muted" style={{ marginBottom: "0.8rem" }}>{avg ? `${avg} out of 5 from ${list.length} ${list.length === 1 ? "review" : "reviews"} on Thovva.` : "No reviews here yet."} You can also <a href={gmapsPlace({ lat, lng })} target="_blank" rel="noopener noreferrer">rate on Google Maps</a>.</p>

      {!configured ? <p className="msg">Reviews switch on once the site is connected to its database.</p>
        : !user ? <p className="msg"><Link href={`/login?next=/p/${placeId}`}>Sign in</Link> to write a review or vote.</p>
        : (
          <form className="form" onSubmit={submit}>
            <div className="field"><label htmlFor="rt">Your rating</label>
              <select id="rt" className="input" value={rating} onChange={(e) => setRating(+e.target.value)}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} out of 5</option>)}</select></div>
            <div className="field"><label htmlFor="rb">Your review</label><textarea id="rb" className="input" value={body} onChange={(e) => setBody(e.target.value)} maxLength={1500} placeholder="What was good, what to know before going" /><small>Posting again replaces your earlier review.</small></div>
            <div><button className="btn" disabled={busy}>Post review</button></div>
            {msg && <p className="msg" role="status">{msg}</p>}
          </form>
        )}

      <div style={{ marginTop: "1rem" }}>
        {sorted.map((r) => {
          const mine = user ? r.review_votes.find((v) => v.user_id === user.id)?.value : 0;
          return (
            <article className="review" key={r.id}>
              <div className="votes">
                <button aria-label="Helpful" className={mine === 1 ? "on" : ""} onClick={() => vote(r, 1)} disabled={!user}>+</button>
                <span aria-label="Score">{score(r)}</span>
                <button aria-label="Not helpful" className={mine === -1 ? "on" : ""} onClick={() => vote(r, -1)} disabled={!user}>−</button>
              </div>
              <div>
                <div><span className="stars" aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span> <b>{r.author}</b> <span className="muted">{new Date(r.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span></div>
                <p>{r.body}</p>
                {user?.id === r.user_id && <button className="icon-btn" onClick={() => remove(r)}>Delete</button>}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
