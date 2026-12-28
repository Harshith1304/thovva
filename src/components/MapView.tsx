"use client";
import { useEffect, useRef, useState } from "react";
import type maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { LatLng } from "@/types";

export type Pin = { id: string; lat: number; lng: number; label: string; kind?: "place" | "landmark" | "me" | "start"; href?: string };

type Props = {
  center: LatLng; zoom?: number; pins?: Pin[]; route?: [number, number][]; tall?: boolean;
  onPick?: (p: LatLng) => void; fitPins?: boolean; ariaLabel?: string;
};

export default function MapView({ center, zoom = 14, pins = [], route, tall, onPick, fitPins, ariaLabel = "Map" }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const lib = useRef<typeof maplibregl | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const [ready, setReady] = useState(false);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    let dead = false;
    import("maplibre-gl").then((m) => {
      if (dead || !box.current) return;
      lib.current = m.default;
      const mp = new m.default.Map({
        container: box.current, center: [center.lng, center.lat], zoom, attributionControl: { compact: true },
        style: { version: 8, sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors" } }, layers: [{ id: "osm", type: "raster", source: "osm" }] },
      });
      mp.addControl(new m.default.NavigationControl({ showCompass: false }), "top-right");
      mp.on("click", (e) => pick.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
      mp.on("load", () => { map.current = mp; setReady(true); });
    });
    return () => { dead = true; map.current?.remove(); map.current = null; setReady(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const mp = map.current, m = lib.current;
    if (!ready || !mp || !m) return;
    markers.current.forEach((k) => k.remove());
    markers.current = pins.map((p) => {
      const el = document.createElement(p.href ? "a" : "div");
      el.className = `pin ${p.kind === "landmark" ? "lm" : p.kind === "me" || p.kind === "start" ? "me" : ""}`;
      el.title = p.label;
      el.setAttribute("aria-label", p.label);
      if (p.href) (el as HTMLAnchorElement).href = p.href;
      return new m.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(mp);
    });
    if (fitPins && pins.length > 1) {
      const b = new m.LngLatBounds();
      pins.forEach((p) => b.extend([p.lng, p.lat]));
      mp.fitBounds(b, { padding: 50, maxZoom: 16, duration: 0 });
    } else if (pins.length === 1) mp.easeTo({ center: [pins[0].lng, pins[0].lat], duration: 0 });
  }, [pins, ready, fitPins]);

  useEffect(() => {
    const mp = map.current;
    if (!ready || !mp) return;
    const data = { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: route ?? [] } };
    const src = mp.getSource("route") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data);
    else if (route?.length) {
      mp.addSource("route", { type: "geojson", data });
      mp.addLayer({ id: "route-casing", type: "line", source: "route", paint: { "line-color": "#ffffff", "line-width": 8 } });
      mp.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": "#b3232f", "line-width": 4 } });
    }
    if (route && route.length > 1 && lib.current) {
      const b = new lib.current.LngLatBounds();
      route.forEach((c) => b.extend(c));
      mp.fitBounds(b, { padding: 50, duration: 0 });
    }
  }, [route, ready]);

  return <div ref={box} className={`map${tall ? " tall" : ""}`} role="region" aria-label={ariaLabel} />;
}
