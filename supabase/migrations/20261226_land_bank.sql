-- ---------------------------------------------------------------
-- Land bank: land leads, high-voltage stations and local substations
-- (December 2026)
-- ---------------------------------------------------------------
-- Backs the Land bank map at /workspace/land-bank/.
--
-- Who can read it: land2grid's own people only, meaning approved admin
-- and BD accounts (is_staff) and approved land, legal and finance
-- accounts (is_team). Partners and visitors get nothing.
-- Who can change it: admins, and only through import_land_bank(), which
-- replaces the whole bank from the workbook in one step.
--
-- This repository is public, so the data itself must never be added
-- here. An admin loads it on the page ("Update from workbook").
--
-- Opening it to partners later: do NOT add a partner policy to these
-- tables, because RLS can't hide single columns such as seller, price or
-- exact location. Add a separate table or function that returns only the
-- agreed columns, and give partners access to that.
--
-- Already applied to the live project on 26 December 2026.
-- Needs is_admin() and is_staff() from 20261212_accounts_and_access.sql
-- and is_team() from 20261213d_team_roles.sql. Safe to re-run.
-- ---------------------------------------------------------------

create table if not exists public.land_bank_leads (
  id text primary key,
  shortlist_rank int,
  state text not null,
  district text not null,
  mandal text,
  village text,
  acres numeric,
  price_lakh_per_acre numeric,
  mw_fit numeric,
  fits_target boolean,
  score numeric,
  ranked boolean not null default true,
  stage text,
  listed text,
  seller text,
  seller_phone text,
  will_lease text,
  lease_rent text,
  survey_numbers text,
  land_check text,
  title_report text,
  watch_out text,
  listing_url text check (listing_url ~* '^https?://'),
  connection_point text,
  connection_match text,
  hv_station text,
  hv_km numeric,
  spare_mw numeric,
  grid_officer_phone text,
  latitude double precision check (latitude between 5 and 38),
  longitude double precision check (longitude between 67 and 98),
  -- How the location was found, in the workbook's words, such as
  -- 'Listing map point', 'Village match' or 'Mandal centre only'.
  location_basis text not null
);

create table if not exists public.land_bank_stations (
  id int primary key,
  name text not null,
  state text not null,
  district text,
  voltage_kv numeric not null,
  near text,
  kind text,
  operator text,
  mva_2013 numeric,
  solar_mw_2013 numeric,
  central_margin text,
  spare_mw numeric,
  spare_confirmed_on text,
  -- Plants, private yards and 400 kV and larger stations: shown on the
  -- map, but not used as a lead's nearest station.
  left_out boolean not null default false,
  latitude double precision not null check (latitude between 5 and 38),
  longitude double precision not null check (longitude between 67 and 98)
);

create table if not exists public.land_bank_substations (
  id text primary key,
  source text not null check (source in ('tg_list', 'ap_2013')),
  name text not null,
  state text not null,
  district text,
  utility text,
  section text,
  fed_from text,
  capacity_mva numeric,
  spare_mw numeric,
  spare_confirmed_on text,
  spare_confirmed_by text,
  hv_station text,
  hv_km numeric,
  repeats_in_district boolean not null default false,
  notes text,
  matched_place text,
  latitude double precision check (latitude between 5 and 38),
  longitude double precision check (longitude between 67 and 98),
  location_basis text not null
);

create table if not exists public.land_bank_imports (
  id bigint generated always as identity primary key,
  imported_at timestamptz not null default now(),
  imported_by uuid references auth.users (id) on delete set null,
  file_name text,
  leads int not null,
  stations int not null,
  substations int not null
);

-- ---------------- Access ----------------

alter table public.land_bank_leads enable row level security;
alter table public.land_bank_stations enable row level security;
alter table public.land_bank_substations enable row level security;
alter table public.land_bank_imports enable row level security;

revoke all on public.land_bank_leads, public.land_bank_stations,
  public.land_bank_substations, public.land_bank_imports from anon, authenticated;
grant select on public.land_bank_leads, public.land_bank_stations,
  public.land_bank_substations, public.land_bank_imports to authenticated;

drop policy if exists "land_bank_leads: land2grid people can read" on public.land_bank_leads;
create policy "land_bank_leads: land2grid people can read"
  on public.land_bank_leads for select to authenticated
  using ((select public.is_staff()) or (select public.is_team()));

drop policy if exists "land_bank_stations: land2grid people can read" on public.land_bank_stations;
create policy "land_bank_stations: land2grid people can read"
  on public.land_bank_stations for select to authenticated
  using ((select public.is_staff()) or (select public.is_team()));

drop policy if exists "land_bank_substations: land2grid people can read" on public.land_bank_substations;
create policy "land_bank_substations: land2grid people can read"
  on public.land_bank_substations for select to authenticated
  using ((select public.is_staff()) or (select public.is_team()));

drop policy if exists "land_bank_imports: land2grid people can read" on public.land_bank_imports;
create policy "land_bank_imports: land2grid people can read"
  on public.land_bank_imports for select to authenticated
  using ((select public.is_staff()) or (select public.is_team()));

-- ---------------- Loading the workbook ----------------
-- p_data: {"leads": [...], "stations": [...], "substations": [...]},
-- each row keyed by the column names above. Everything happens in one
-- transaction: if any row is refused, the bank stays as it was.

create or replace function public.import_land_bank(p_data jsonb, p_file_name text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  n_leads int;
  n_stations int;
  n_subs int;
begin
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  -- An empty layer means the file wasn't read properly, so don't wipe
  -- good data with it.
  if coalesce(jsonb_array_length(p_data->'leads'), 0) = 0
     or coalesce(jsonb_array_length(p_data->'stations'), 0) = 0
     or coalesce(jsonb_array_length(p_data->'substations'), 0) = 0 then
    raise exception 'empty_layer' using errcode = 'check_violation';
  end if;

  delete from public.land_bank_leads where id is not null;
  delete from public.land_bank_stations where id is not null;
  delete from public.land_bank_substations where id is not null;

  insert into public.land_bank_leads
    select * from jsonb_populate_recordset(null::public.land_bank_leads, p_data->'leads');
  get diagnostics n_leads = row_count;
  insert into public.land_bank_stations
    select * from jsonb_populate_recordset(null::public.land_bank_stations, p_data->'stations');
  get diagnostics n_stations = row_count;
  insert into public.land_bank_substations
    select * from jsonb_populate_recordset(null::public.land_bank_substations, p_data->'substations');
  get diagnostics n_subs = row_count;

  insert into public.land_bank_imports (imported_by, file_name, leads, stations, substations)
  values (auth.uid(), left(p_file_name, 200), n_leads, n_stations, n_subs);

  return jsonb_build_object('leads', n_leads, 'stations', n_stations, 'substations', n_subs);
end;
$$;
revoke execute on function public.import_land_bank(jsonb, text) from public, anon;
grant execute on function public.import_land_bank(jsonb, text) to authenticated;
