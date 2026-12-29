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
  const [msg, setMsg] = useState<{ text: string; kind: "ok" | "err" } | null>(null);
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
    if (body.trim().length < 10) { setMsg({ text: "Write at least 10 characters so your review helps others.", kind: "err" }); return; }
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("reviews").upsert({ place_id: placeId, user_id: user.id, author: displayName(user), rating, body: body.trim() }, { onConflict: "place_id,user_id" });
    setBusy(false);
    if (error) setMsg({ text: "Could not post your review. Try again.", kind: "err" });
    else { setBody(""); setMsg({ text: "Review posted.", kind: "ok" }); load(); }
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
      <div className="review-summary">
        <div>
          <div className="review-score">{avg ?? "—"}</div>
          <div className="stars" style={{ fontSize: "0.95rem" }}>
            {avg ? "★".repeat(Math.round(Number(avg))) + "☆".repeat(5 - Math.round(Number(avg))) : "No ratings yet"}
          </div>
        </div>
        <div className="muted" style={{ fontSize: "0.92rem" }}>
          {list.length > 0 ? `Based on ${list.length} community ${list.length === 1 ? "review" : "reviews"} on Thovva.` : "Be the first local to review this place."}
          <br />
          You can also <a href={gmapsPlace({ lat, lng })} target="_blank" rel="noopener noreferrer">view ratings on Google Maps</a>.
        </div>
      </div>

      {!configured ? (
        <p className="msg info">Reviews switch on once the site is connected to Supabase.</p>
      ) : !user ? (
        <p className="msg info"><Link href={`/login?next=/p/${placeId}`}>Sign in</Link> to write a review or vote on helpful ones.</p>
      ) : (
        <form className="card form" style={{ maxWidth: 620, marginBottom: "1.2rem" }} onSubmit={submit}>
          <div className="field">
            <label>Your rating</label>
            <div className="star-picker" role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" className={`star-btn${rating >= n ? " on" : ""}`} aria-pressed={rating === n} aria-label={`${n} out of 5`} onClick={() => setRating(n)}>
                  ★
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="rb">Your review</label>
            <textarea id="rb" className="input" value={body} onChange={(e) => setBody(e.target.value)} maxLength={1500} placeholder="How was the service, prices, or wait time?" />
            <small>Posting again updates your earlier review.</small>
          </div>
          <div><button className="btn primary" disabled={busy}>{busy ? "Posting..." : "Post review"}</button></div>
          {msg && <p className={`msg ${msg.kind}`} role="status">{msg.text}</p>}
        </form>
      )}

      <div>
        {sorted.map((r) => {
          const mine = user ? r.review_votes.find((v) => v.user_id === user.id)?.value : 0;
          return (
            <article className="review" key={r.id}>
              <div className="votes">
                <button aria-label="Helpful" className={mine === 1 ? "on" : ""} onClick={() => vote(r, 1)} disabled={!user}>+</button>
                <span aria-label="Score" style={{ fontSize: "0.85rem", fontWeight: 650 }}>{score(r)}</span>
                <button aria-label="Not helpful" className={mine === -1 ? "on" : ""} onClick={() => vote(r, -1)} disabled={!user}>−</button>
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap", marginBottom: "0.25rem" }}>
                  <span className="stars" aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
                  <b>{r.author}</b>
                  <span className="muted" style={{ fontSize: "0.84rem" }}>{new Date(r.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
                </div>
                <p style={{ maxWidth: "65ch" }}>{r.body}</p>
                {user?.id === r.user_id && <button className="icon-btn" style={{ marginTop: "0.55rem" }} onClick={() => remove(r)}>Delete</button>}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
