"use client";
import Link from "next/link";
import { useTown } from "@/lib/usePlaces";

export default function TownLists({ kind }: { kind: "nagars" | "landmarks" }) {
  const town = useTown();
  if (!town) return <p className="muted">Loading</p>;
  const empty = kind === "nagars" ? !town.nagars.length : !town.landmarks.length;
  if (empty) return <p className="muted">None added yet. <Link href="/add">Add one</Link>.</p>;
  return (
    <div className="runin">
      {kind === "nagars" ? town.nagars.map((n) => <Link key={n.slug} href={`/search?nagar=${n.slug}`}>{n.name}</Link>) : town.landmarks.map((l) => <Link key={l.id} href={`/search?ref=${l.id}`}>{l.name}</Link>)}
    </div>
  );
}
