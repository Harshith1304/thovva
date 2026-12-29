"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useTown } from "@/lib/usePlaces";
import { CHILDREN, childById } from "@/lib/categories";
import { normalize } from "@/lib/geo";
import { CategoryIcon, IconClock, IconCompass, IconSearch } from "./Icons";

export default function HeroSearch() {
  const r = useRouter();
  const town = useTown();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);

  const hits = useMemo(() => {
    const term = normalize(q);
    if (!term || term.length < 2) return { places: [], cats: [] };
    const cats = CHILDREN.filter((c) =>
      normalize(`${c.name} ${c.te} ${c.aka.join(" ")}`).includes(term)
    ).slice(0, 3);
    const places = (town?.places ?? [])
      .filter((p) => p.placeStatus !== "duplicate")
      .filter((p) => {
        const c = childById(p.cat);
        return normalize(`${p.name} ${p.te ?? ""} ${c?.name ?? ""} ${p.address ?? ""}`).includes(term);
      })
      .slice(0, 5);
    return { places, cats };
  }, [q, town]);

  const showDrop = open && (hits.places.length > 0 || hits.cats.length > 0);

  return (
    <>
      <div className="hero-search-wrap">
        <form
          className="hero-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setOpen(false);
            r.push(`/search?q=${encodeURIComponent(q.trim())}`);
          }}
        >
          <IconSearch size={19} className="hero-search-icon" />
          <label className="sr" htmlFor="hq">Search Sircilla</label>
          <input
            id="hq"
            value={q}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 160)}
            onChange={(e) => { setQ(e.target.value); setOpen(true); }}
            placeholder="Search hospital, MRO office, bakery, tiffin, nagar..."
            autoComplete="off"
          />
          <button type="submit">Search</button>
        </form>

        {showDrop && (
          <div className="search-dropdown" role="listbox">
            {hits.cats.map((c) => (
              <Link key={c.id} href={`/search?cat=${c.id}`} className="search-hit">
                <span className="search-hit-main">
                  <IconSearch size={15} className="muted" />
                  <span className="search-hit-name">{c.name}</span>
                </span>
                <span className="search-hit-kind">Category</span>
              </Link>
            ))}
            {hits.places.map((p) => (
              <Link key={p.id} href={`/p/${p.id}`} className="search-hit">
                <span className="search-hit-main">
                  <CategoryIcon parentId={p.parent} size={15} />
                  <span className="search-hit-name">{p.name}</span>
                </span>
                <span className="search-hit-kind">{childById(p.cat)?.name}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="chips">
        <Link className="chip accent" href="/search?open=1"><IconClock size={14} /> Open right now</Link>
        <Link className="chip" href="/search?near=1"><IconCompass size={14} /> Near me</Link>
        <Link className="chip" href="/search?cat=hospital">Hospitals</Link>
        <Link className="chip" href="/search?cat=pharmacy">Medical shops</Link>
        <Link className="chip" href="/search?cat=tiffin">Tiffin centres</Link>
        <Link className="chip" href="/search?cat=govt">Govt offices</Link>
        <Link className="chip" href="/search?cat=busstand">Bus stands</Link>
      </div>
    </>
  );
}
