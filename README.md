# Thovva (తొవ్వ): Sircilla, street by street

Offices, hospitals, food, shops, schools, bus and auto stands, nagars and landmarks of Sircilla, with open-now hours, directions, reviews, saved and visited lists, and a shareable location image.
Stack: Next.js 14, TypeScript, MapLibre + OpenStreetMap, OSRM routing, Supabase.

## 1. Run it (Windows, Node 20.6+)

```
npm install
```
```
copy .env.example .env.local
```
```
npm run data:osm
```
```
npm run data:build
```
```
npm run dev
```

## 2. Data pipeline

| Command | What it does |
|---|---|
| `npm run data:osm` | Downloads OpenStreetMap data. Default **core** mode uses Sircilla's administrative boundary if OSM has one (else a core box). Failed requests retry with backoff, finished jobs are cached in `scripts\.cache`, so reruns only fetch what is missing or older than 30 days. |
| `npm run data:build` | Classifies, validates, de-duplicates and merges OSM + `manual\*` into `public\data\town.json`. Prints counts and writes logs to `scripts\logs`. |
| `npm run data:export` | CSV, JSON, GeoJSON and Excel into `exports\`, only for sources whose licence allows export. |
| `npm run data:test` | Full pipeline test against a fake Overpass server (offline, about 1 minute). |

Wider area, split into a 3x3 grid of small requests (PowerShell): `$env:THOVVA_COVERAGE="expanded"; npm run data:osm`. In cmd: `set THOVVA_COVERAGE=expanded && npm run data:osm`. Use `node scripts/import-osm.mjs --force` to ignore the cache.

Settings (boundary name, boxes, grid, rate limit, endpoints, how far a nagar guess may reach) are in `scripts\coverage.json`. Categories are in `src\data\categories.json`; OSM tag mappings in `scripts\lib\osm-classify.mjs`.

### Reading the logs (`scripts\logs`)

| File | Contents |
|---|---|
| `build-report.json` | Totals by group, kind and source; named vs generic; hours and phone coverage; compared with the previous build |
| `build-duplicates.json` | `merges` (applied: exact or high confidence) and `candidates` (not merged, for you to review: possible, same building, branch) |
| `build-skipped.jsonl` | Objects not imported, with the reason, for example `shop=unknown_value` or `unnamed:hardware`. The top reasons show which tag to map next. |
| `build-invalid.jsonl` | Rejected records (bad or out-of-area coordinates, unknown manual category, invalid opening hours dropped) |
| `osm-failed.jsonl` / `osm-success.jsonl` | Every download attempt |

Every record carries `sources` (provider, original id, licence), `verification` (`source-derived`, `admin-entered`, `community-approved`) and a date. Nothing is marked verified automatically. A nagar taken from an address tag is `source`; one guessed as the nearest nagar within 500 m is labelled `inferred-nearest`.

## 3. Where places come from

| Source | How | Live without redeploy? |
|---|---|---|
| OpenStreetMap | `data:osm` then `data:build` | No, rebuild and redeploy |
| `manual\places.csv` | Excel: `name,te,cat,lat,lng,nagar,hours,address,phone` | No, rebuild |
| `manual\*.json` | Same data, plus `nagars.json` and `landmarks.json` | No, rebuild |
| Add-a-place form | Anyone, no account. Admin queue | Yes, on approval |

Walking survey: open `/add` on your phone and tap **Use my location** at each shop.

## Licensing rules built into the pipeline

Google Maps and Apple Maps are never scraped. Per-source storage and export rules live in `scripts\providers\policy.json`. Google Places and Mappls are listed as **not implemented**: their terms do not allow storing or exporting results, and Google results must be shown on a Google map. See "What is not done yet".

## What is not done yet

| Item | Why |
|---|---|
| Google Places / Mappls adapters | Need your API key (billing for Google) and, for Mappls, written permission to store. Without that they can only be live lookups, not data. |
| Report a closed shop, suggest new hours, confirm a place, flag a duplicate | Planned next. Needs a database migration and admin screens. |
| Duplicate review screen in /admin | Today, candidates are in `build-duplicates.json`. |
| Moving all POIs into Supabase | Not needed yet. Static JSON plus live approved entries works. Revisit past about 5,000 places. |

## 4. Admin and approvals

1. Create a Supabase project (supabase.com, free), run `supabase/schema.sql` in the SQL editor.
2. Put the project URL and anon key in `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`), restart `npm run dev`.
3. Sign up on the site at `/login` with your own email.
4. In the SQL editor run (your email): `insert into admins (user_id) select id from auth.users where email = 'you@example.com';`
5. Reload. An **Admin** link appears in the header. At `/admin` you see pending suggestions, can fix any field or the pin, then Approve or Reject.

## 5. Deploy

Push to GitHub, import in Vercel, add the three env vars (`NEXT_PUBLIC_SITE_URL` = your domain).

## Limits

| Item | Detail |
|---|---|
| Coverage | OpenStreetMap has few small Sircilla shops. Expect the community form and your own walking survey to supply most of them. |
| Google / Apple Maps | Their data cannot be copied (terms of service). Each place links out to Google Maps instead. |
| Routing | Public OSRM demo server, car profile. Fine for launch, self-host later. |
| Open now | As accurate as the hours entered. No hours means "Hours not listed". |
| Spam | The form has a hidden trap field and a 15 second cooldown. Nothing is public until you approve it. |
