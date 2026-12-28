-- Thovva database schema.
-- Supabase dashboard -> SQL editor -> paste all of this -> Run.
-- Safe to run on a fresh project OR re-run on an existing Thovva project (uses IF NOT EXISTS and ADD COLUMN IF NOT EXISTS).

create table if not exists reviews (
  id uuid primary key default gen_random_uuid(),
  place_id text not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author text not null,
  rating int not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 10 and 1500),
  created_at timestamptz not null default now(),
  unique (place_id, user_id)
);

create table if not exists review_votes (
  review_id uuid not null references reviews(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  primary key (review_id, user_id)
);

create table if not exists saved_places (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  place_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, place_id)
);

create table if not exists visited_places (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  place_id text not null,
  visited_at timestamptz not null default now(),
  primary key (user_id, place_id)
);

-- Admins: people allowed to approve or reject suggestions and change requests.
create table if not exists admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function is_admin() returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from admins where user_id = auth.uid()) $$;

-- New place / nagar / landmark submissions from anyone (no account needed).
create table if not exists submissions (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'place' check (kind in ('place', 'nagar', 'landmark')),
  name text not null check (char_length(name) between 2 and 120),
  name_te text check (char_length(name_te) <= 120),
  category text check (char_length(category) <= 40),
  nagar text check (char_length(nagar) <= 80),
  address text check (char_length(address) <= 240),
  phone text check (char_length(phone) <= 40),
  hours text check (char_length(hours) <= 160),
  details text check (char_length(details) <= 800),
  contact text check (char_length(contact) <= 120),   -- submitter's optional contact; admin-only, never shown publicly
  source_url text check (char_length(source_url) <= 500),
  submitted_by uuid references auth.users(id) on delete set null,
  admin_note text check (char_length(admin_note) <= 500),
  lat double precision not null check (lat between 18.0 and 18.8),
  lng double precision not null check (lng between 78.4 and 79.3),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- Safe additive columns if upgrading from v1 schema
alter table submissions add column if not exists source_url text check (char_length(source_url) <= 500);
alter table submissions add column if not exists submitted_by uuid references auth.users(id) on delete set null;
alter table submissions add column if not exists admin_note text check (char_length(admin_note) <= 500);
create index if not exists submissions_status_idx on submissions(status, created_at desc);
create index if not exists submissions_user_idx on submissions(submitted_by, created_at desc);

create or replace view public_places as
  select id, kind, name, name_te, category, nagar, address, phone, hours, details, lat, lng, created_at
  from submissions where status = 'approved';
grant select on public_places to anon, authenticated;

-- Community change requests (edit details, report closed, temp closed, reopen, flag duplicate).
create table if not exists change_requests (
  id uuid primary key default gen_random_uuid(),
  place_id text not null check (char_length(place_id) between 1 and 120),
  place_name text not null check (char_length(place_name) between 1 and 160),
  request_type text not null default 'edit' check (request_type in ('edit', 'closed', 'temp_closed', 'reopen', 'duplicate')),
  changes jsonb not null default '{}'::jsonb,
  note text check (char_length(note) <= 1000),
  contact text check (char_length(contact) <= 120),   -- admin-only, never shown publicly
  submitted_by uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text check (char_length(admin_note) <= 500),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists change_requests_status_idx on change_requests(status, created_at desc);
create index if not exists change_requests_place_idx on change_requests(place_id);
create index if not exists change_requests_user_idx on change_requests(submitted_by, created_at desc);

-- Live approved overrides layered dynamically over static town.json & public_places (no redeploy needed).
create table if not exists place_overrides (
  place_id text primary key check (char_length(place_id) between 1 and 120),
  patch jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
grant select on place_overrides to anon, authenticated;

-- Community confirmations ("I verified this place is still open & accurate").
create table if not exists place_confirmations (
  place_id text not null check (char_length(place_id) between 1 and 120),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  confirmed_at timestamptz not null default now(),
  primary key (place_id, user_id)
);
grant select on place_confirmations to anon, authenticated;

-- Enable Row Level Security
alter table reviews enable row level security;
alter table review_votes enable row level security;
alter table saved_places enable row level security;
alter table visited_places enable row level security;
alter table admins enable row level security;
alter table submissions enable row level security;
alter table change_requests enable row level security;
alter table place_overrides enable row level security;
alter table place_confirmations enable row level security;

-- Drop & recreate policies safely so the script is idempotent
drop policy if exists "reviews readable" on reviews;
drop policy if exists "reviews insert own" on reviews;
drop policy if exists "reviews update own" on reviews;
drop policy if exists "reviews delete own" on reviews;
drop policy if exists "votes readable" on review_votes;
drop policy if exists "votes insert own" on review_votes;
drop policy if exists "votes update own" on review_votes;
drop policy if exists "votes delete own" on review_votes;
drop policy if exists "saved own" on saved_places;
drop policy if exists "visited own" on visited_places;
drop policy if exists "admins see own row" on admins;
drop policy if exists "anyone submits pending" on submissions;
drop policy if exists "admin inserts any" on submissions;
drop policy if exists "admin reads all" on submissions;
drop policy if exists "submitter reads own submissions" on submissions;
drop policy if exists "admin updates" on submissions;
drop policy if exists "admin deletes" on submissions;
drop policy if exists "anyone requests change" on change_requests;
drop policy if exists "admin inserts change_requests" on change_requests;
drop policy if exists "admin reads change_requests" on change_requests;
drop policy if exists "submitter reads own change_requests" on change_requests;
drop policy if exists "admin updates change_requests" on change_requests;
drop policy if exists "admin deletes change_requests" on change_requests;
drop policy if exists "overrides readable" on place_overrides;
drop policy if exists "admin manages overrides" on place_overrides;
drop policy if exists "confirmations readable" on place_confirmations;
drop policy if exists "confirmations insert own" on place_confirmations;
drop policy if exists "confirmations delete own" on place_confirmations;

create policy "reviews readable" on reviews for select using (true);
create policy "reviews insert own" on reviews for insert to authenticated with check (user_id = auth.uid());
create policy "reviews update own" on reviews for update to authenticated using (user_id = auth.uid());
create policy "reviews delete own" on reviews for delete to authenticated using (user_id = auth.uid());

create policy "votes readable" on review_votes for select using (true);
create policy "votes insert own" on review_votes for insert to authenticated with check (user_id = auth.uid());
create policy "votes update own" on review_votes for update to authenticated using (user_id = auth.uid());
create policy "votes delete own" on review_votes for delete to authenticated using (user_id = auth.uid());

create policy "saved own" on saved_places for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "visited own" on visited_places for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "admins see own row" on admins for select to authenticated using (user_id = auth.uid());

-- Submissions
create policy "anyone submits pending" on submissions for insert to anon, authenticated
  with check (status = 'pending' and (submitted_by is null or submitted_by = auth.uid()));
create policy "admin inserts any" on submissions for insert to authenticated with check (is_admin());
create policy "admin reads all" on submissions for select to authenticated using (is_admin());
create policy "submitter reads own submissions" on submissions for select to authenticated using (submitted_by = auth.uid());
create policy "admin updates" on submissions for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin deletes" on submissions for delete to authenticated using (is_admin());

-- Change requests
create policy "anyone requests change" on change_requests for insert to anon, authenticated
  with check (status = 'pending' and (submitted_by is null or submitted_by = auth.uid()));
create policy "admin inserts change_requests" on change_requests for insert to authenticated with check (is_admin());
create policy "admin reads change_requests" on change_requests for select to authenticated using (is_admin());
create policy "submitter reads own change_requests" on change_requests for select to authenticated using (submitted_by = auth.uid());
create policy "admin updates change_requests" on change_requests for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin deletes change_requests" on change_requests for delete to authenticated using (is_admin());

-- Live overrides (public read, admin write)
create policy "overrides readable" on place_overrides for select using (true);
create policy "admin manages overrides" on place_overrides for all to authenticated using (is_admin()) with check (is_admin());

-- Community confirmations
create policy "confirmations readable" on place_confirmations for select using (true);
create policy "confirmations insert own" on place_confirmations for insert to authenticated with check (user_id = auth.uid());
create policy "confirmations delete own" on place_confirmations for delete to authenticated using (user_id = auth.uid());

-- AFTER you create your own account on the site, make yourself admin (replace the email):
--   insert into admins (user_id) select id from auth.users where email = 'you@example.com';
