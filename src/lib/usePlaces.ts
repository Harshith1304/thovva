"use client";
import { useEffect, useState } from "react";
import type { Town } from "@/types";
import { fetchRemote, mergeTown } from "./remote";

let promise: Promise<Town> | null = null;

export function invalidateTownCache() {
  promise = null;
}

export function loadTown(force = false): Promise<Town> {
  if (!promise || force) {
    promise = Promise.all([
      fetch("/data/town.json").then((r) => r.json() as Promise<Town>),
      fetchRemote(),
    ]).then(([t, r]) => mergeTown(t, r));
    promise.catch(() => { promise = null; });
  }
  return promise;
}

export function useTown(): Town | null {
  const [town, setTown] = useState<Town | null>(null);
  useEffect(() => { loadTown().then(setTown).catch(() => setTown(null)); }, []);
  return town;
}
