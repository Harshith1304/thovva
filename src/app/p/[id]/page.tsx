import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getTown, getTownLive, resolvePlace } from "@/lib/places";
import { childById } from "@/lib/categories";
import { compass, distance, formatDistance } from "@/lib/geo";
import OpenBadge from "@/components/OpenBadge";
import PlaceActions from "@/components/PlaceActions";
import DirectionsPanel from "@/components/DirectionsPanel";
import ReviewSection from "@/components/ReviewSection";
import { CategoryIcon, IconAlert, IconCheckCircle } from "@/components/Icons";

export const dynamicParams = true;
export const revalidate = 60;
export function generateStaticParams() { return getTown().places.map((p) => ({ id: p.id })); }

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const p = await resolvePlace(params.id);
  if (!p) return { title: "Place not found" };
  return { title: p.name, description: `${p.name}, ${childById(p.cat)?.name} in Sircilla.` };
}

export default async function PlacePage({ params }: { params: { id: string } }) {
  const p = await resolvePlace(params.id);
  if (!p) notFound();
  const town = await getTownLive();
  const cat = childById(p.cat);
  const nagar = town.nagars.find((n) => n.slug === p.nagar);
  const nearest = town.landmarks.map((l) => ({ l, d: distance(l, p) })).sort((a, b) => a.d - b.d)[0];
  const landmarkLine = nearest ? `${formatDistance(nearest.d)} ${compass(nearest.l, p)} of ${nearest.l.name}` : undefined;
  const dupTarget = p.duplicateOf ? town.places.find((x) => x.id === p.duplicateOf) : undefined;

  return (
    <>
      <div className="place-hero">
        <p className="crumbs">
          <Link href="/search">Explore</Link>
          <span>/</span>
          <Link href={`/search?cat=${cat?.id}`}>{cat?.name}</Link>
          {nagar && (
            <>
              <span>/</span>
              <Link href={`/search?nagar=${nagar.slug}`}>{nagar.name}</Link>
            </>
          )}
        </p>

        <div className="place-title-row">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", marginBottom: "0.4rem", flexWrap: "wrap" }}>
              <span className="cat-icon" style={{ width: 34, height: 34 }}><CategoryIcon parentId={p.parent} size={17} /></span>
              {p.placeStatus !== "closed" && p.placeStatus !== "temp_closed" && <OpenBadge hours={p.hours} />}
              {p.source === "community" && <span className="tag community">Community added</span>}
              {Boolean(p.confirmedCount) && (
                <span className="tag verified"><IconCheckCircle size={12} /> Verified by {p.confirmedCount}</span>
              )}
              {p.overrideUpdated && <span className="tag">Updated {p.overrideUpdated}</span>}
            </div>
            <h1>{p.name}</h1>
            {p.te && <p className="te muted" lang="te" style={{ fontSize: "1.2rem", marginTop: "0.3rem" }}>{p.te}</p>}
            {landmarkLine && <p className="where">{landmarkLine}{nagar ? `, in ${nagar.name}` : ""}.</p>}
          </div>
        </div>

        {p.placeStatus === "closed" && (
          <div className="status-banner closed" role="alert">
            <IconAlert size={18} />
            <span>Residents reported this place is permanently closed. Think it reopened? Click &ldquo;Suggest edit&rdquo; below.</span>
          </div>
        )}
        {p.placeStatus === "temp_closed" && (
          <div className="status-banner temp_closed" role="alert">
            <IconAlert size={18} />
            <span>This place is marked temporarily closed. Call ahead before visiting.</span>
          </div>
        )}
        {p.placeStatus === "duplicate" && (
          <div className="status-banner duplicate" role="alert">
            <IconAlert size={18} />
            <span>
              This entry was marked as a duplicate.
              {dupTarget ? <> View the main page: <Link href={`/p/${dupTarget.id}`}>{dupTarget.name}</Link>.</> : null}
            </span>
          </div>
        )}

        <PlaceActions
          place={p}
          snap={{
            name: p.name,
            te: p.te,
            category: cat?.name ?? "",
            nagar: nagar?.name,
            landmarkLine,
            address: p.address,
            hours: p.hours,
            lat: p.lat,
            lng: p.lng,
          }}
        />
      </div>

      <section className="section place-grid">
        <div className="card">
          <h2 className="section-title" style={{ fontSize: "1.35rem", marginBottom: "0.7rem" }}>Details</h2>
          <dl className="facts">
            <div className="fact-row">
              <dt>Status</dt>
              <dd>
                {p.placeStatus === "closed" ? <span className="tag danger">Permanently closed</span>
                  : p.placeStatus === "temp_closed" ? <span className="tag warn">Temporarily closed</span>
                  : <OpenBadge hours={p.hours} />}
              </dd>
            </div>
            <div className="fact-row">
              <dt>Category</dt>
              <dd><Link href={`/search?cat=${cat?.id}`}>{cat?.name}</Link></dd>
            </div>
            {nagar && (
              <div className="fact-row">
                <dt>Nagar</dt>
                <dd><Link href={`/search?nagar=${nagar.slug}`}>{nagar.name}</Link></dd>
              </div>
            )}
            {p.hours && <div className="fact-row"><dt>Hours</dt><dd>{p.hours}</dd></div>}
            {p.address && <div className="fact-row"><dt>Address</dt><dd>{p.address}</dd></div>}
            {p.phone && (
              <div className="fact-row">
                <dt>Phone</dt>
                <dd><a href={`tel:${p.phone.replace(/\s/g, "")}`} style={{ fontWeight: 600 }}>{p.phone}</a></dd>
              </div>
            )}
            {p.website && (
              <div className="fact-row">
                <dt>Website</dt>
                <dd><a href={p.website} rel="noopener noreferrer" target="_blank">{p.website.replace(/^https?:\/\//, "")}</a></dd>
              </div>
            )}
            <div className="fact-row">
              <dt>Coordinates</dt>
              <dd style={{ fontVariantNumeric: "tabular-nums" }}>{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</dd>
            </div>
            <div className="fact-row">
              <dt>Source</dt>
              <dd className="muted" style={{ fontSize: "0.86rem" }}>
                {p.source === "osm" ? "OpenStreetMap" : p.source === "overture" ? "Overture Maps" : p.source === "community" ? "Community submission" : "Admin survey"}
                {p.updated ? ` · ${p.updated}` : ""}
              </dd>
            </div>
          </dl>
        </div>

        <div className="card">
          <h2 className="section-title" style={{ fontSize: "1.35rem", marginBottom: "0.8rem" }}>Getting there</h2>
          <DirectionsPanel to={{ lat: p.lat, lng: p.lng }} name={p.name} landmarks={town.landmarks} nagars={town.nagars} />
        </div>
      </section>

      <section className="section">
        <h2 className="section-title" style={{ marginBottom: "1rem" }}>Reviews</h2>
        <ReviewSection placeId={p.id} lat={p.lat} lng={p.lng} />
      </section>
    </>
  );
}
