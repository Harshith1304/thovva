# Thovva (తొవ్వ): Sircilla, street by street

Offices, hospitals, food, shops, schools, bus and auto stands, nagars and landmarks of Sircilla, with open-now hours, directions, reviews, saved and visited lists, community edit requests with admin approval, live overrides, and a shareable location image.

Stack: **Next.js 14**, **TypeScript**, **MapLibre + OpenStreetMap**, **OSRM routing**, **Supabase**.

## 1. Run it

```bash
npm install
cp .env.example .env.local   # on Windows: copy .env.example .env.local
npm run data:build
npm run dev
```

## 2. Pulling MUCH more locations (no Google Maps scraping!)

OpenStreetMap alone has only ~78 mapped places in Sircilla. Google Maps Terms of Service forbid scraping/copying Google Maps data into a database. Instead, Thovva now supports **four legal, high-yield ways** to grow Sircilla's map:

| Method | How | Live without redeploy? |
|---|---|---|
| **Overture Maps Places** *(best free bulk source — CDLA-Permissive-2.0)* | Download Sircilla places GeoJSON from [explore.overturemaps.org](https://explore.overturemaps.org) or run `overturemaps download --bbox=78.756,18.337,78.866,18.438 -f geojson --type=place -o scripts/.cache/overture-places.geojson`, then run `npm run data:overture && npm run data:build` — **OR** upload that `.geojson` directly inside **`/admin` → Bulk Import**! | Yes if uploaded in `/admin`! |
| **Admin Bulk Import (`/admin` → Bulk Import)** | Upload `.csv`/`.tsv`/`.geojson` or paste rows (`name,cat,lat,lng,nagar,phone,hours,address` **or** `name,cat,google_maps_url`). Previews validation & duplicate checks, then publishes live in 1 click. | **Yes, immediately** |
| **Quick-add with Google Maps Share Link (`/add`)** | Paste any Google Maps share link (or raw `lat, lng`, or search Sircilla via OpenStreetMap Nominatim). Client-side URL parsing extracts the exact pin coordinates and place name automatically — zero scraping. | **Yes, on admin approval** |
| **OpenStreetMap + Manual CSV** | `npm run data:osm` (try `THOVVA_COVERAGE=expanded`) + `manual/places.csv` + `manual/nagars.json` + `manual/landmarks.json`, then `npm run data:build`. | No (rebuild & deploy) |

## 3. Data pipeline commands

| Command | What it does |
|---|---|
| `npm run data:osm` | Downloads OpenStreetMap data for Sircilla via Overpass API with caching & retries. |
| `npm run data:overture` | Converts `scripts/.cache/overture-places.geojson` (Overture Maps Foundation, CDLA-Permissive-2.0) into `scripts/.cache/overture-raw.json`. |
| `npm run data:build` | Merges OSM + Overture + `manual/*` with validation, deduplication, and provenance into `public/data/town.json`. |
| `npm run data:export` | Exports CSV, JSON, GeoJSON, and Excel into `exports/` for sources whose licence allows export. |
| `npm run data:test` | Runs offline pipeline tests against a mock Overpass server. |

## 4. User Change Requests & Admin Approval (Live Overrides)

1. On **any place page** (`/p/[id]`), visitors can click **Suggest edit** to:
   - Edit name, Telugu name, category, nagar, address, phone, hours, website, or drag/re-pin coordinates on the map (or paste a Google Maps share link).
   - Report **Temporarily closed**, **Permanently closed**, **Reopen**, or **Flag as duplicate**.
2. Signed-in users can also click **Verify info** to confirm a place is open and accurate, and track their submissions & edit requests (with status + admin notes) on **`/me`**.
3. On **`/admin`**, admins get a full Moderation Hub:
   - **Change requests** with side-by-side **Current → Proposed** diff table and grey-vs-red pin comparison map. Clicking **Approve & apply live** writes into `place_overrides`, updating the live site immediately with no redeploy.
   - **New places** approval queue with inline editing and pin adjuster map.
   - **Live overrides** manager (inspect or revert any live override).
   - **Bulk import** (CSV / TSV / Google Maps links / Overture GeoJSON).
   - **Duplicates & export** (fuzzy duplicate detector within 120 m + CSV/JSON backup export).

## 5. Supabase setup & migration

- **Fresh Supabase project**: run `supabase/schema.sql` in the SQL editor.
- **Upgrading an existing v1 project**: run `supabase/migrations/002_change_requests.sql` in the SQL editor.
- Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_SITE_URL` in `.env.local` (and Vercel).
- Sign up at `/login`, then promote yourself to admin in SQL:
  ```sql
  insert into admins (user_id) select id from auth.users where email = 'you@example.com';
  ```
- Reload — an **Admin** link appears in the header.
