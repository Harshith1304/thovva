"use client";
import { useEffect, useState } from "react";
import { openState, type OpenState } from "@/lib/hours";

export default function OpenBadge({ hours }: { hours?: string }) {
  const [s, setS] = useState<OpenState | null>(null);
  useEffect(() => {
    setS(openState(hours));
    const t = setInterval(() => setS(openState(hours)), 60_000);
    return () => clearInterval(t);
  }, [hours]);
  if (!s) return <span className="badge unknown">&nbsp;</span>;
  return <span className={`badge ${s.status}`}>{s.label}</span>;
}
