-- ---------------------------------------------------------------
-- Partner workspace: site screening requests (December 2026)
-- ---------------------------------------------------------------
-- A partner describes a site (state, location, MW, land, nearest
-- substation, sale model) and gets an instant first read from the
-- state roadmap in the browser. Saving it sends the request to the
-- land2grid team, who reply with a status and a note.
--
-- Each new request is also copied into public.enquiries, so it shows
-- on the admin page's Enquiries tab with everything else.
--
-- Run once in Supabase > SQL Editor, after
-- 20261212_accounts_and_access.sql. Safe to re-run.
-- ---------------------------------------------------------------

create table if not exists public.site_screenings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete set null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  requester_name text,
  requester_email text,
  state text not null check (length(state) between 1 and 80),
  district text check (district is null or length(district) <= 120),
  village text check (village is null or length(village) <= 160),
  latitude numeric check (latitude is null or latitude between -90 and 90),
  longitude numeric check (longitude is null or longitude between -180 and 180),
  capacity_mw numeric not null check (capacity_mw > 0 and capacity_mw <= 5000),
  land_acres numeric check (land_acres is null or (land_acres > 0 and land_acres <= 100000)),
  land_status text check (land_status is null or land_status in ('not_identified', 'identified', 'in_talks', 'under_agreement', 'owned')),
  tenure text check (tenure is null or tenure in ('buy', 'lease', 'either')),
  substation text check (substation is null or length(substation) <= 160),
  substation_km numeric check (substation_km is null or (substation_km >= 0 and substation_km <= 1000)),
  substation_kv numeric check (substation_kv is null or (substation_kv > 0 and substation_kv <= 1200)),
  sale_model text check (sale_model is null or sale_model in ('captive', 'group_captive', 'third_party', 'utility', 'undecided')),
  target_cod text check (target_cod is null or target_cod ~ '^\d{4}-\d{2}$'),
  notes text check (notes is null or length(notes) <= 4000),
  status text not null default 'new' check (status in ('new', 'reviewing', 'site_visit', 'feasible', 'not_feasible', 'closed')),
  response text check (response is null or length(response) <= 4000),
  responded_by uuid references auth.users(id) on delete set null,
  responded_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists site_screenings_company_idx on public.site_screenings (company_id, created_at desc);

alter table public.site_screenings enable row level security;
grant select, insert, update on public.site_screenings to authenticated;

-- Any approved account can send a request, as itself.
drop policy if exists "site_screenings: approved can insert own" on public.site_screenings;
create policy "site_screenings: approved can insert own"
  on public.site_screenings for insert
  with check (public.is_approved() and created_by = auth.uid() and status = 'new' and response is null);

-- A partner sees their own requests and their colleagues'; staff see all.
drop policy if exists "site_screenings: read own company or staff" on public.site_screenings;
create policy "site_screenings: read own company or staff"
  on public.site_screenings for select
  using (
    public.is_staff()
    or (public.is_approved() and created_by = auth.uid())
    or (company_id is not null and company_id = public.my_company_id())
  );

-- Only staff change a request (status and reply).
drop policy if exists "site_screenings: staff can update" on public.site_screenings;
create policy "site_screenings: staff can update"
  on public.site_screenings for update
  using (public.is_staff())
  with check (public.is_staff());

-- Company, name and email come from the requester's profile, never
-- from the browser.
create or replace function public.site_screenings_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    select p.company_id, coalesce(nullif(trim(p.full_name), ''), p.email), p.email
      into new.company_id, new.requester_name, new.requester_email
    from public.profiles p where p.id = auth.uid();
    new.status := 'new';
    new.response := null;
    new.responded_by := null;
    new.responded_at := null;
  elsif new.status is distinct from old.status or new.response is distinct from old.response then
    new.responded_by := auth.uid();
    new.responded_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists site_screenings_stamp on public.site_screenings;
create trigger site_screenings_stamp
  before insert or update on public.site_screenings
  for each row execute function public.site_screenings_stamp();

-- Copy each new request into the admin page's Enquiries list.
create or replace function public.site_screenings_to_enquiry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  co text;
begin
  select c.name into co from public.companies c where c.id = new.company_id;
  insert into public.enquiries (name, email, company, state, capacity, need, message)
  values (
    coalesce(new.requester_name, 'Partner'),
    coalesce(new.requester_email, ''),
    co,
    new.state,
    new.capacity_mw::text || ' MW',
    'Site screening (partner workspace)',
    concat_ws(E'\n',
      'Location: ' || concat_ws(', ', new.village, new.district, new.state),
      case when new.latitude is not null then 'Coordinates: ' || new.latitude || ', ' || new.longitude end,
      case when new.land_acres is not null then 'Land: ' || new.land_acres || ' acres' end,
      case when new.land_status is not null then 'Land status: ' || replace(new.land_status, '_', ' ') end,
      case when new.substation is not null then 'Substation: ' || new.substation ||
        coalesce(', ' || new.substation_km || ' km', '') || coalesce(', ' || new.substation_kv || ' kV', '') end,
      case when new.sale_model is not null then 'Sale model: ' || replace(new.sale_model, '_', ' ') end,
      case when new.target_cod is not null then 'Target COD: ' || new.target_cod end,
      new.notes,
      'Reply on the Site screening tab of the partner workspace.'
    )
  );
  return new;
end;
$$;
drop trigger if exists site_screenings_to_enquiry on public.site_screenings;
create trigger site_screenings_to_enquiry
  after insert on public.site_screenings
  for each row execute function public.site_screenings_to_enquiry();
