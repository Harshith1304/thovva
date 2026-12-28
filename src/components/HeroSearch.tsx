"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function HeroSearch() {
  const r = useRouter();
  const [q, setQ] = useState("");
  return (
    <>
      <form className="hero-search" role="search" onSubmit={(e) => { e.preventDefault(); r.push(`/search?q=${encodeURIComponent(q.trim())}`); }}>
        <label className="sr" htmlFor="hq">Search Sircilla</label>
        <input id="hq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tiffin centre, MRO office, chicken, gym" autoComplete="off" />
        <button type="submit">Search</button>
      </form>
      <div className="chips">
        <a className="chip" href="/search?open=1">Open right now</a>
        <a className="chip" href="/search?near=1">Near me</a>
        <a className="chip" href="/search?cat=tiffin">Tiffin</a>
        <a className="chip" href="/search?cat=autostand">Auto stands to villages</a>
        <a className="chip" href="/search?cat=pharmacy&open=1">Medical shops open now</a>
      </div>
    </>
  );
}
