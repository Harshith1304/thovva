import Link from "next/link";
import HeroSearch from "@/components/HeroSearch";
import HomeShowcase from "@/components/HomeShowcase";
import { IconCompass, IconPlus } from "@/components/Icons";

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="hero-content">
          <span className="hero-eyebrow">Rajanna Sircilla · Telangana</span>
          <h1 className="hero-title">Sircilla, street by street.</h1>
          <p className="hero-sub">
            Offices, hospitals, tiffin centres, medical shops, colleges, auto stands and every nagar in town — with live open-now hours, routes, and community updates.
          </p>
          <HeroSearch />
        </div>

        <div className="swatch" aria-hidden="true">
          <div className="swatch-meta">
            <span>Town Guide</span>
            <span>505301</span>
          </div>
          <div>
            <p className="swatch-word" lang="te">తొవ్వ</p>
            <p className="swatch-caption">The path through Sircilla — woven by residents.</p>
          </div>
        </div>
      </section>

      <HomeShowcase />

      <section className="section" aria-labelledby="missing">
        <div className="cta-banner">
          <div>
            <h2 id="missing">Know a shop or wrong detail?</h2>
            <p>
              Small local shops often are not on any map. Drop a pin in seconds by pasting a Google Maps link, searching, or using your GPS — or open any place to suggest an edit.
            </p>
          </div>
          <div className="actions" style={{ margin: 0 }}>
            <Link className="btn primary" href="/add"><IconPlus size={16} /> Add a place</Link>
            <Link className="btn quiet" href="/search"><IconCompass size={16} /> Explore map</Link>
          </div>
        </div>
      </section>
    </>
  );
}
