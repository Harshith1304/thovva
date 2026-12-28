export type Place = {
  id: string; name: string; te?: string; cat: string; parent: string;
  lat: number; lng: number; nagar?: string; address?: string; phone?: string;
  hours?: string; website?: string; source: "osm" | "manual"; sample?: boolean;
  sources?: { source: string; id: string; licence?: string; retrieved?: string }[]; verification?: string; updated?: string;
  street?: string; ward?: string; nagarMethod?: "source" | "manual" | "inferred-nearest" | "community";
};
export type Nagar = { slug: string; name: string; te?: string; lat: number; lng: number; sample?: boolean };
export type Landmark = { id: string; name: string; te?: string; lat: number; lng: number; sample?: boolean };
export type Town = { generatedAt: string; center: { lat: number; lng: number }; nagars: Nagar[]; landmarks: Landmark[]; places: Place[] };
export type LatLng = { lat: number; lng: number };
