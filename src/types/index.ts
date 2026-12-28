export type PlaceStatus = "open" | "closed" | "temp_closed" | "duplicate";

export type Place = {
  id: string;
  name: string;
  te?: string;
  cat: string;
  parent: string;
  lat: number;
  lng: number;
  nagar?: string;
  address?: string;
  phone?: string;
  hours?: string;
  website?: string;
  source: "osm" | "overture" | "manual" | "community";
  sample?: boolean;
  sources?: { source: string; id: string; licence?: string; retrieved?: string }[];
  verification?: string;
  updated?: string;
  street?: string;
  ward?: string;
  nagarMethod?: "source" | "manual" | "inferred-nearest" | "community";
  /** Dynamic status applied via admin-approved change requests (place_overrides). */
  placeStatus?: PlaceStatus;
  duplicateOf?: string;
  overrideUpdated?: string;
  confirmedCount?: number;
  lastConfirmed?: string;
};

export type Nagar = { slug: string; name: string; te?: string; lat: number; lng: number; sample?: boolean };
export type Landmark = { id: string; name: string; te?: string; lat: number; lng: number; sample?: boolean };
export type Town = { generatedAt: string; center: { lat: number; lng: number }; nagars: Nagar[]; landmarks: Landmark[]; places: Place[] };
export type LatLng = { lat: number; lng: number };

export type ChangeRequestType = "edit" | "closed" | "temp_closed" | "reopen" | "duplicate";
export type RequestStatus = "pending" | "approved" | "rejected";

export type PlacePatch = {
  name?: string;
  te?: string;
  cat?: string;
  nagar?: string;
  address?: string;
  phone?: string;
  hours?: string;
  website?: string;
  lat?: number;
  lng?: number;
  status?: PlaceStatus;
  duplicate_of?: string;
};

export type ChangeRequestRow = {
  id: string;
  place_id: string;
  place_name: string;
  request_type: ChangeRequestType;
  changes: PlacePatch;
  note: string | null;
  contact: string | null;
  submitted_by: string | null;
  status: RequestStatus;
  admin_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type SubmissionRow = {
  id: string;
  kind: "place" | "nagar" | "landmark";
  name: string;
  name_te: string | null;
  category: string | null;
  nagar: string | null;
  address: string | null;
  phone: string | null;
  hours: string | null;
  details: string | null;
  contact: string | null;
  source_url: string | null;
  submitted_by: string | null;
  admin_note: string | null;
  lat: number;
  lng: number;
  status: RequestStatus;
  created_at: string;
  reviewed_at: string | null;
};
