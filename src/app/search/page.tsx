import { Suspense } from "react";
import Explorer from "@/components/Explorer";

export const metadata = { title: "Explore Sircilla" };
export default function SearchPage() {
  return <Suspense fallback={<p style={{ paddingTop: "2rem" }}>Loading</p>}><Explorer /></Suspense>;
}
