-- Incremental migration for existing Thovva Supabase projects.
-- Run this in Supabase Dashboard -> SQL Editor if you already ran the original v1 schema.sql.

alter table submissions add column if not exists source_url text check (char_length(source_url) <= 500);
alter table submissions add column if not exists submitted_by uuid references auth.users(id) on delete set null;
alter table submissions add column if not exists admin_note text check (char_length(admin_note) <= 500);
create index if not exists submissions_user_idx on submissions(submitted_by, created_at desc);

create table if not exists change_requests (
  id uuid primary key default gen_random_uuid(),
  place_id text not null check (char_length(place_id) between 1 and 120),
  place_name text not null check (char_length(place_name) between 1 and 160),
  request_type text not null default 'edit' check (request_type in ('edit', 'closed', 'temp_closed', 'reopen', 'duplicate')),
  changes jsonb not null default '{}'::jsonb,
  note text check (char_length(note) <= 1000),
  contact text check (char_length(contact) <= 120),
  submitted_by uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text check (char_length(admin_note) <= 500),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists change_requests_status_idx on change_requests(status, created_at desc);
create index if not exists change_requests_place_idx on change_requests(place_id);
create index if not exists change_requests_user_idx on change_requests(submitted_by, created_at desc);

create table if not exists place_overrides (
  place_id text primary key check (char_length(place_id) between 1 and 120),
  patch jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
grant select on place_overrides to anon, authenticated;

create table if not exists place_confirmations (
  place_id text not null check (char_length(place_id) between 1 and 120),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  confirmed_at timestamptz not null default now(),
  primary key (place_id, user_id)
);
grant select on place_confirmations to anon, authenticated;

alter table change_requests enable row level security;
alter table place_overrides enable row level security;
alter table place_confirmations enable row level security;

drop policy if exists "anyone submits pending" on submissions;
drop policy if exists "submitter reads own submissions" on submissions;
create policy "anyone submits pending" on submissions for insert to anon, authenticated
  with check (status = 'pending' and (submitted_by is null or submitted_by = auth.uid()));
create policy "submitter reads own submissions" on submissions for select to authenticated using (submitted_by = auth.uid());

drop policy if exists "anyone requests change" on change_requests;
drop policy if exists "admin inserts change_requests" on change_requests;
drop policy if exists "admin reads change_requests" on change_requests;
drop policy if exists "submitter reads own change_requests" on change_requests;
drop policy if exists "admin updates change_requests" on change_requests;
drop policy if exists "admin deletes change_requests" on change_requests;
create policy "anyone requests change" on change_requests for insert to anon, authenticated
  with check (status = 'pending' and (submitted_by is null or submitted_by = auth.uid()));
create policy "admin inserts change_requests" on change_requests for insert to authenticated with check (is_admin());
create policy "admin reads change_requests" on change_requests for select to authenticated using (is_admin());
create policy "submitter reads own change_requests" on change_requests for select to authenticated using (submitted_by = auth.uid());
create policy "admin updates change_requests" on change_requests for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin deletes change_requests" on change_requests for delete to authenticated using (is_admin());

drop policy if exists "overrides readable" on place_overrides;
drop policy if exists "admin manages overrides" on place_overrides;
create policy "overrides readable" on place_overrides for select using (true);
create policy "admin manages overrides" on place_overrides for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists "confirmations readable" on place_confirmations;
drop policy if exists "confirmations insert own" on place_confirmations;
drop policy if exists "confirmations delete own" on place_confirmations;
create policy "confirmations readable" on place_confirmations for select using (true);
create policy "confirmations insert own" on place_confirmations for insert to authenticated with check (user_id = auth.uid());
create policy "confirmations delete own" on place_confirmations for delete to authenticated using (user_id = auth.uid());
