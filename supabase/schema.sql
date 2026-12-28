-- Thovva database. Supabase dashboard -> SQL editor -> paste all of this -> Run.
-- Safe to run on a fresh project. (If you already ran the older Dhaaram schema, run  drop table if exists submissions cascade;  first.)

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
  place_id text not null, created_at timestamptz not null default now(),
  primary key (user_id, place_id)
);
create table if not exists visited_places (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  place_id text not null, visited_at timestamptz not null default now(),
  primary key (user_id, place_id)
);

-- Admins: people allowed to approve or reject suggestions.
create table if not exists admins (user_id uuid primary key references auth.users(id) on delete cascade);
create or replace function is_admin() returns boolean language sql security definer stable set search_path = public as
  $$ select exists (select 1 from admins where user_id = auth.uid()) $$;

-- Suggestions from anyone (no account needed). Public site only ever sees status = 'approved' through the view below.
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
  lat double precision not null check (lat between 18.0 and 18.8),
  lng double precision not null check (lng between 78.4 and 79.3),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists submissions_status_idx on submissions(status, created_at desc);

create or replace view public_places as
  select id, kind, name, name_te, category, nagar, address, phone, hours, details, lat, lng, created_at
  from submissions where status = 'approved';
grant select on public_places to anon, authenticated;

alter table reviews enable row level security;
alter table review_votes enable row level security;
alter table saved_places enable row level security;
alter table visited_places enable row level security;
alter table admins enable row level security;
alter table submissions enable row level security;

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

-- Anyone, even signed out, may submit. Only as 'pending'. Admins may insert already-approved entries.
create policy "anyone submits pending" on submissions for insert to anon, authenticated with check (status = 'pending');
create policy "admin inserts any" on submissions for insert to authenticated with check (is_admin());
create policy "admin reads all" on submissions for select to authenticated using (is_admin());
create policy "admin updates" on submissions for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin deletes" on submissions for delete to authenticated using (is_admin());

-- AFTER you create your own account on the site, make yourself admin (replace the email):
--   insert into admins (user_id) select id from auth.users where email = 'you@example.com';
