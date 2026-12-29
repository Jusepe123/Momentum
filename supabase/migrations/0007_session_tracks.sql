-- GPS track of a recorded run or ride. One row per session, written once by
-- the phone at upload. Kept out of cardio_details because a track is ~250 KB
-- per hour and the session list must never load it.
--
-- raw:    every fix as [epoch ms, lat, lon, accuracy m, speed m/s, altitude m],
--         including the ones the distance filter rejected, so a wrong distance
--         can be replayed later.
-- stats:  the filter's counters, clock offset and recording segments.
-- route / splits / elevation_gain_m: derived on the phone; null until the app
--         version that computes them.

create table public.session_tracks (
  session_id uuid primary key references public.sessions (id) on delete cascade,
  filter_version smallint not null check (filter_version > 0),
  raw jsonb not null,
  stats jsonb not null,
  route jsonb,
  splits jsonb,
  elevation_gain_m numeric(6, 1) check (elevation_gain_m between 0 and 99999.9),
  created_at timestamptz not null default now(),
  -- CASE, not AND: Postgres may evaluate AND in any order, and
  -- jsonb_array_length raises on a non-array.
  constraint session_tracks_raw_check check (
    case when jsonb_typeof(raw) = 'array'
      then jsonb_array_length(raw) between 1 and 20000 and octet_length(raw::text) <= 4000000
      else false end
  ),
  constraint session_tracks_stats_check check (
    jsonb_typeof(stats) = 'object' and octet_length(stats::text) <= 100000
  ),
  constraint session_tracks_route_check check (
    route is null or (jsonb_typeof(route) = 'array' and octet_length(route::text) <= 500000)
  ),
  constraint session_tracks_splits_check check (
    splits is null or (jsonb_typeof(splits) = 'array' and octet_length(splits::text) <= 200000)
  )
);

-- Same guard as cardio_details: the parent must be a run/bike session.
-- Body unchanged from 0004; only the message now covers both tables.
create or replace function public.enforce_cardio_session_sport()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.sessions
    where id = new.session_id and sport in ('run', 'bike')
  ) then
    raise exception '%.session_id must reference a run/bike session', tg_table_name;
  end if;
  return new;
end $$;

create trigger session_tracks_sport_check
  before insert or update of session_id on public.session_tracks
  for each row execute function public.enforce_cardio_session_sport();

-- A track also freezes the session's sport (0001 covered sets and cardio only).
create or replace function public.prevent_sport_change_with_details()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.sport <> old.sport and (
    exists (select 1 from public.strength_sets where session_id = old.id)
    or exists (select 1 from public.cardio_details where session_id = old.id)
    or exists (select 1 from public.session_tracks where session_id = old.id)
  ) then
    raise exception 'cannot change sport on a session that already has detail rows';
  end if;
  return new;
end $$;

-- Least privilege: the app only inserts and reads. Rows disappear with their
-- session through the cascade, which needs no delete grant.
revoke all on public.session_tracks from anon, authenticated;
grant select, insert on public.session_tracks to authenticated;

alter table public.session_tracks enable row level security;

create policy session_tracks_select on public.session_tracks
  for select to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = public.session_tracks.session_id
        and s.user_id = (select auth.uid())
    )
  );

create policy session_tracks_insert on public.session_tracks
  for insert to authenticated
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = public.session_tracks.session_id
        and s.user_id = (select auth.uid())
    )
  );
