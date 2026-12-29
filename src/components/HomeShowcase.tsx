"use client";
import Link from "next/link";
import { useMemo } from "react";
import { useTown } from "@/lib/usePlaces";
import { PARENTS } from "@/lib/categories";
import { istNow, openState } from "@/lib/hours";
import { CategoryIcon, IconCompass, IconPin } from "./Icons";

export default function HomeShowcase() {
  const town = useTown();

  const stats = useMemo(() => {
    if (!town) return null;
    const active = town.places.filter((p) => p.placeStatus !== "duplicate" && p.placeStatus !== "closed");
    const now = istNow();
    const openNow = active.filter((p) => openState(p.hours, now).status === "open").length;
    const byParent: Record<string, number> = {};
    const byNagar: Record<string, number> = {};
    for (const p of active) {
      byParent[p.parent] = (byParent[p.parent] || 0) + 1;
      if (p.nagar) byNagar[p.nagar] = (byNagar[p.nagar] || 0) + 1;
    }
    return { total: active.length, openNow, nagars: town.nagars.length, landmarks: town.landmarks.length, byParent, byNagar };
  }, [town]);

  return (
    <>
      <section aria-label="Town summary" className="pulse-grid">
        <div className="pulse-card">
          <span className="pulse-val">{stats ? stats.total : "—"}</span>
          <span className="pulse-label">Places mapped</span>
        </div>
        <div className="pulse-card">
          <span className="pulse-val ok">{stats ? stats.openNow : "—"}</span>
          <span className="pulse-label">Open right now</span>
        </div>
        <div className="pulse-card">
          <span className="pulse-val">{stats ? stats.nagars : "—"}</span>
          <span className="pulse-label">Nagars listed</span>
        </div>
        <div className="pulse-card">
          <span className="pulse-val">{stats ? stats.landmarks : "—"}</span>
          <span className="pulse-label">Key landmarks</span>
        </div>
      </section>

      <section className="section" aria-labelledby="browse">
        <div className="section-head">
          <div>
            <h2 id="browse" className="section-title">Browse by category</h2>
            <p className="section-sub">Pick a group or jump straight to a specific kind of place.</p>
          </div>
          <Link href="/search" className="btn quiet sm">View all places</Link>
        </div>

        <div className="cat-grid">
          {PARENTS.map((p) => {
            const count = stats?.byParent[p.id] ?? 0;
            return (
              <div className="cat-card" key={p.id}>
                <Link href={`/search?cat=${p.id}`} className="cat-card-head">
                  <div className="cat-card-title">
                    <span className="cat-icon"><CategoryIcon parentId={p.id} size={19} /></span>
                    <div>
                      <h3>{p.name}</h3>
                      <span className="te" lang="te">{p.te}</span>
                    </div>
                  </div>
                  <span className={`cat-count${count > 0 ? " has" : ""}`}>{stats ? count : "…"}</span>
                </Link>
                <div className="cat-links">
                  {p.children.slice(0, 6).map((c) => (
                    <Link key={c.id} href={`/search?cat=${c.id}`}>{c.name}</Link>
                  ))}
                  {p.children.length > 6 && (
                    <Link href={`/search?cat=${p.id}`}>+{p.children.length - 6} more</Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="section" aria-labelledby="landmarks">
        <div className="section-head">
          <div>
            <h2 id="landmarks" className="section-title">Landmarks</h2>
            <p className="section-sub">Pick a chowk or statue to see everything nearby, sorted by distance.</p>
          </div>
        </div>
        {town && town.landmarks.length > 0 ? (
          <div className="spot-grid">
            {town.landmarks.map((l) => (
              <Link key={l.id} href={`/search?ref=${l.id}`} className="spot-card">
                <span className="spot-card-main">
                  <span className="spot-dot"><IconCompass size={16} /></span>
                  <span>
                    <div className="spot-name">{l.name}</div>
                    <div className="spot-sub">See nearby places</div>
                  </span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="msg info">No landmarks added yet. <Link href="/add">Pin one</Link> to help locals navigate.</p>
        )}
      </section>

      <section className="section" aria-labelledby="nagars">
        <div className="section-head">
          <div>
            <h2 id="nagars" className="section-title">Nagars and colonies</h2>
            <p className="section-sub">Browse shops, clinics, and offices inside each neighbourhood.</p>
          </div>
          <Link href="/add" className="btn quiet sm">Add a nagar</Link>
        </div>
        {town && town.nagars.length > 0 ? (
          <div className="spot-grid">
            {town.nagars.map((n) => (
              <Link key={n.slug} href={`/search?nagar=${n.slug}`} className="spot-card">
                <span className="spot-card-main">
                  <span className="spot-dot nagar"><IconPin size={16} /></span>
                  <span>
                    <div className="spot-name">{n.name}</div>
                    <div className="spot-sub">{stats?.byNagar[n.slug] ?? 0} places</div>
                  </span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="msg info">
            OpenStreetMap does not have Sircilla&apos;s nagars mapped yet. Add them live at <Link href="/add">Add a place</Link> (choose &ldquo;Nagar or colony&rdquo;) or bulk import in <Link href="/admin">Admin</Link> — once added, every nearby place auto-links to its nagar.
          </div>
        )}
      </section>
    </>
  );
}
