import Link from "next/link";
import HeroSearch from "@/components/HeroSearch";
import { PARENTS } from "@/lib/categories";
import TownLists from "@/components/TownLists";

export default function Home() {
  return (
    <>
      <section className="hero">
        <div>
          <h1 className="hero-title">Sircilla, street by street.</h1>
          <p className="hero-sub">Every office, clinic, tiffin centre, shop and auto stand in town, with the nagar it sits in, whether it is open right now, and the way there.</p>
          <HeroSearch />
        </div>
        <div className="swatch" aria-hidden="true"><p lang="te">తొవ్వ</p></div>
      </section>

      <section className="section" aria-labelledby="browse">
        <h2 id="browse" className="section-title">Find by kind</h2>
        <div className="index">
          {PARENTS.map((p) => (
            <div className="index-row" key={p.id}>
              <h3><Link href={`/search?cat=${p.id}`}>{p.name}</Link><span className="te" lang="te">{p.te}</span></h3>
              <div className="kids">{p.children.map((c) => <Link key={c.id} href={`/search?cat=${c.id}`}>{c.name}</Link>)}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="nagars">
        <h2 id="nagars" className="section-title">Nagars</h2>
        <TownLists kind="nagars" />
      </section>

      <section className="section" aria-labelledby="landmarks">
        <h2 id="landmarks" className="section-title">Landmarks</h2>
        <p className="muted" style={{ marginBottom: "0.8rem" }}>Pick one to see what is around it.</p>
        <TownLists kind="landmarks" />
      </section>

      <section className="section" aria-labelledby="missing">
        <h2 id="missing" className="section-title">Something missing?</h2>
        <p style={{ maxWidth: "52ch" }}>Small shops often are not on any map. If you know one, drop a pin. No account needed, and it goes live after a quick check.</p>
        <div className="actions"><Link className="btn" href="/add">Add a place</Link></div>
      </section>
    </>
  );
}
