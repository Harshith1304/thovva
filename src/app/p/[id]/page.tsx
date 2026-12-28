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

  return (
    <>
      <div className="place-head">
        <p className="crumbs"><Link href={`/search?cat=${cat?.id}`}>{cat?.name}</Link>{nagar && <> in <Link href={`/search?nagar=${nagar.slug}`}>{nagar.name}</Link></>}</p>
        <h1>{p.name}</h1>
        {p.te && <p className="te muted" lang="te" style={{ fontSize: "1.2rem", marginTop: "0.3rem" }}>{p.te}</p>}
        {landmarkLine && <p className="where">{landmarkLine}{nagar ? `, in ${nagar.name}` : ""}.</p>}
        <PlaceActions id={p.id} name={p.name} lat={p.lat} lng={p.lng} snap={{ name: p.name, te: p.te, category: cat?.name ?? "", nagar: nagar?.name, landmarkLine, address: p.address, hours: p.hours, lat: p.lat, lng: p.lng }} />
      </div>

      <section className="section place-grid">
        <div>
          <h2 className="section-title">Details</h2>
          <dl className="facts">
            <dt>Right now</dt><dd><OpenBadge hours={p.hours} /></dd>
            {p.hours && <><dt>Hours</dt><dd>{p.hours}</dd></>}
            {p.address && <><dt>Address</dt><dd>{p.address}</dd></>}
            {p.phone && <><dt>Phone</dt><dd><a href={`tel:${p.phone.replace(/\s/g, "")}`}>{p.phone}</a></dd></>}
            {p.website && <><dt>Website</dt><dd><a href={p.website} rel="noopener noreferrer" target="_blank">{p.website.replace(/^https?:\/\//, "")}</a></dd></>}
            <dt>Coordinates</dt><dd>{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</dd>
          </dl>
          <p className="muted">Something wrong or changed? <Link href="/add">Send a correction</Link>.</p>
        </div>
        <div>
          <h2 className="section-title">Getting there</h2>
          <DirectionsPanel to={{ lat: p.lat, lng: p.lng }} name={p.name} landmarks={town.landmarks} nagars={town.nagars} />
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">Reviews</h2>
        <ReviewSection placeId={p.id} lat={p.lat} lng={p.lng} />
      </section>
    </>
  );
}
