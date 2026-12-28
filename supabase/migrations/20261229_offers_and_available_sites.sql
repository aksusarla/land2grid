-- ---------------------------------------------------------------
-- Offers, uploaded bills and available sites (December 2026)
-- ---------------------------------------------------------------
-- 1. A developer or EPC reads only its own company's projects. Until
--    now any approved partner could read every project: names, exact
--    coordinates, substations and status.
-- 2. Staff choose which unassigned projects to show partners as
--    available sites. A partner sees the state, MW and how far land,
--    grid and buyer have got. Never the name, place or substation.
-- 3. A partner can ask about an available site, or about a state.
-- 4. A buyer can upload bills, and ask for offers on a site.
--
-- Run once in Supabase > SQL Editor, after 20261228_buyer_sites.sql.
-- Safe to re-run. No site is shown to partners until staff tick it.
-- Test: supabase/tests/offers_and_sites_test.sql
-- ---------------------------------------------------------------

-- 1. The pipeline is private ------------------------------------------
drop policy if exists "projects: approved users can read" on public.projects;
drop policy if exists "projects: own company or land2grid can read" on public.projects;
create policy "projects: own company or land2grid can read"
  on public.projects for select to authenticated
  using (
    public.is_staff() or public.is_team()
    or (public.is_approved() and not public.is_buyer()
        and company_id is not null and company_id = public.my_company_id())
  );

-- 2. Available sites ---------------------------------------------------
alter table public.projects add column if not exists listed boolean not null default false;

-- Status text is typed by hand and can hold a place name, so partners get
-- one of a few fixed phrases instead. level: 0 not started, 1 under way,
-- 2 done. Anything unfamiliar becomes "Ask us".
create or replace function public.site_status(kind text, t text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('level', split_part(x, '|', 1)::int, 'text', split_part(x, '|', 2)) from (select case kind
    when 'land' then case
      when t ilike '%to be acquired%' or t ilike 'not %' then '0|Not identified yet'
      when t ilike '%under dd%' then '1|Identified, title being checked'
      when t ilike '%under process%' then '1|In progress'
      when t ~* '^(acquired|secured|owned|registered|leased)\M' then '2|Secured'
      else '0|Ask us' end
    when 'grid' then case
      when t ilike '%to be acquired%' or t ilike '%yet to apply%' then '0|Not applied yet'
      when t ~* '^(granted|approved)\M' then '2|Approved'
      when t ilike 'applied%' and t ilike '%completed%' then '1|Applied, load flow study done'
      when t ilike 'applied%' and t ilike '%underway%' then '1|Applied, load flow study under way'
      when t ilike 'applied%' then '1|Applied'
      when t ~* '\m(gss|s/s|substation)\M' then '0|Substation identified, not applied yet'
      else '0|Ask us' end
    else case
      when t ~* '^signed\M' then '2|Signed'
      when t ilike '%negotiation%' then '1|Under negotiation'
      when t ilike '%captive%' then '1|Captive consumer'
      when t ilike '%discussion%' then '1|Under discussion'
      else '0|Ask us' end
    end) s(x)
$$;
revoke execute on function public.site_status(text, text) from public, anon;
grant execute on function public.site_status(text, text) to authenticated;

create or replace function public.available_sites()
returns table (id uuid, ref text, state text, capacity_mw numeric, land jsonb, grid jsonb, buyer jsonb, updated date)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, upper(left(p.id::text, 4)), p.state, p.capacity,
    public.site_status('land', p.land), public.site_status('grid', p.connectivity), public.site_status('buyer', p.ppa), p.last_updated
  from public.projects p
  where p.listed and p.company_id is null
    and (public.is_staff() or (public.is_approved() and not public.is_buyer() and not public.is_team()))
  order by p.state, p.capacity desc
$$;
revoke execute on function public.available_sites() from public, anon;
grant execute on function public.available_sites() to authenticated;

-- 3. Requests about a site or a state -----------------------------------
create table if not exists public.site_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  site_ref text,
  state text not null check (length(state) between 1 and 80),
  capacity_mw numeric check (capacity_mw is null or (capacity_mw > 0 and capacity_mw <= 5000)),
  message text check (message is null or length(message) <= 2000),
  company_id uuid references public.companies(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  requester_name text,
  requester_email text,
  status text not null default 'new' check (status in ('new', 'talking', 'shared', 'closed')),
  response text check (response is null or length(response) <= 4000),
  responded_by uuid references auth.users(id) on delete set null,
  responded_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists site_requests_company_idx on public.site_requests (company_id, created_at desc);
alter table public.site_requests enable row level security;
revoke all on public.site_requests from anon;
grant select, insert, update on public.site_requests to authenticated;

-- 4. Requests for offers ------------------------------------------------
create table if not exists public.offer_requests (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.buyer_sites(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  pay text not null check (pay in ('own', 'developer', 'unsure')),
  timing text check (timing is null or timing in ('now', 'six_months', 'later')),
  notes text check (notes is null or length(notes) <= 2000),
  -- What the page showed when they asked, so our reply starts there.
  shown jsonb not null default '{}'::jsonb check (jsonb_typeof(shown) = 'object' and length(shown::text) <= 4000),
  created_by uuid references auth.users(id) on delete set null,
  requester_name text,
  requester_email text,
  status text not null default 'new' check (status in ('new', 'checking', 'mandate', 'collecting', 'ready', 'closed')),
  response text check (response is null or length(response) <= 4000),
  responded_by uuid references auth.users(id) on delete set null,
  responded_at timestamptz,
  created_at timestamptz not null default now()
);
-- One open request for each site.
create unique index if not exists offer_requests_one_open on public.offer_requests (site_id) where status <> 'closed';
create index if not exists offer_requests_company_idx on public.offer_requests (company_id, created_at desc);
alter table public.offer_requests enable row level security;
revoke all on public.offer_requests from anon;
grant select, insert, update on public.offer_requests to authenticated;

-- Who asked, and for which company, comes from the database and never
-- from the browser. Only staff change a request once it is sent.
create or replace function public.request_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  who record;
  pr record;
begin
  if tg_op = 'UPDATE' then
    if new.status is distinct from old.status or new.response is distinct from old.response then
      new.responded_by := auth.uid();
      new.responded_at := now();
    end if;
    return new;
  end if;
  select p.company_id, coalesce(nullif(trim(p.full_name), ''), p.email) as name, p.email into who
  from public.profiles p where p.id = auth.uid();
  new.created_by := auth.uid();
  new.requester_name := who.name;
  new.requester_email := who.email;
  new.status := 'new';
  new.response := null;
  new.responded_by := null;
  new.responded_at := null;
  new.created_at := now();
  if tg_table_name = 'offer_requests' then
    select s.company_id into new.company_id from public.buyer_sites s where s.id = new.site_id;
  else
    new.company_id := who.company_id;
    new.site_ref := null;
    if new.project_id is not null then
      select p.state, p.capacity, upper(left(p.id::text, 4)) as ref into pr
      from public.projects p where p.id = new.project_id and p.listed and p.company_id is null;
      if not found then raise exception 'site_not_available' using errcode = 'P0002'; end if;
      new.state := pr.state;
      new.capacity_mw := pr.capacity;
      new.site_ref := pr.ref;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.request_stamp() from public, anon, authenticated;
drop trigger if exists site_requests_stamp on public.site_requests;
create trigger site_requests_stamp before insert or update on public.site_requests
  for each row execute function public.request_stamp();
drop trigger if exists offer_requests_stamp on public.offer_requests;
create trigger offer_requests_stamp before insert or update on public.offer_requests
  for each row execute function public.request_stamp();

drop policy if exists "site_requests: partners can ask" on public.site_requests;
create policy "site_requests: partners can ask" on public.site_requests
  for insert to authenticated
  with check (public.is_approved() and not public.is_buyer() and not public.is_team() and created_by = auth.uid());
drop policy if exists "site_requests: own company or staff can read" on public.site_requests;
create policy "site_requests: own company or staff can read" on public.site_requests
  for select to authenticated
  using (public.is_staff() or (public.is_approved() and not public.is_buyer()
    and (created_by = auth.uid() or (company_id is not null and company_id = public.my_company_id()))));
drop policy if exists "site_requests: staff can reply" on public.site_requests;
create policy "site_requests: staff can reply" on public.site_requests
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "offer_requests: buyers can ask" on public.offer_requests;
create policy "offer_requests: buyers can ask" on public.offer_requests
  for insert to authenticated with check (public.is_staff() or public.buys_for(company_id));
drop policy if exists "offer_requests: own company or staff can read" on public.offer_requests;
create policy "offer_requests: own company or staff can read" on public.offer_requests
  for select to authenticated using (public.is_staff() or public.buys_for(company_id));
drop policy if exists "offer_requests: staff can reply" on public.offer_requests;
create policy "offer_requests: staff can reply" on public.offer_requests
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- 5. Uploaded bills -----------------------------------------------------
-- Private bucket. Paths are <company_id>/<time>-<name>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('buyer-bills', 'buyer-bills', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.buyer_bills (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  path text not null unique,
  size bigint,
  entered_at timestamptz,
  uploaded_by uuid references auth.users(id) on delete set null,
  uploader_name text,
  created_at timestamptz not null default now()
);
create index if not exists buyer_bills_company_idx on public.buyer_bills (company_id, created_at desc);
alter table public.buyer_bills enable row level security;
revoke all on public.buyer_bills from anon;
grant select, insert, update, delete on public.buyer_bills to authenticated;

create or replace function public.buyer_bills_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.uploaded_by := auth.uid();
  new.created_at := now();
  new.entered_at := null;
  select coalesce(nullif(trim(p.full_name), ''), p.email) into new.uploader_name from public.profiles p where p.id = auth.uid();
  return new;
end;
$$;
revoke execute on function public.buyer_bills_stamp() from public, anon, authenticated;
drop trigger if exists buyer_bills_stamp on public.buyer_bills;
create trigger buyer_bills_stamp before insert on public.buyer_bills
  for each row execute function public.buyer_bills_stamp();

drop policy if exists "buyer_bills: own company or staff can read" on public.buyer_bills;
create policy "buyer_bills: own company or staff can read" on public.buyer_bills
  for select to authenticated using (public.is_staff() or public.buys_for(company_id));
drop policy if exists "buyer_bills: own company or staff can add" on public.buyer_bills;
create policy "buyer_bills: own company or staff can add" on public.buyer_bills
  for insert to authenticated
  with check ((public.is_staff() or public.buys_for(company_id)) and split_part(path, '/', 1) = company_id::text);
drop policy if exists "buyer_bills: staff can mark as entered" on public.buyer_bills;
create policy "buyer_bills: staff can mark as entered" on public.buyer_bills
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists "buyer_bills: staff or uploader can delete" on public.buyer_bills;
create policy "buyer_bills: staff or uploader can delete" on public.buyer_bills
  for delete to authenticated
  using (public.is_staff() or (uploaded_by = auth.uid() and public.buys_for(company_id)));

-- project_id_from_path() reads the first folder of a path as an id.
drop policy if exists "buyer-bills: own company or staff can read" on storage.objects;
create policy "buyer-bills: own company or staff can read" on storage.objects
  for select to authenticated
  using (bucket_id = 'buyer-bills' and (public.is_staff() or public.buys_for(public.project_id_from_path(name))));
drop policy if exists "buyer-bills: own company or staff can add" on storage.objects;
create policy "buyer-bills: own company or staff can add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'buyer-bills' and (public.is_staff() or public.buys_for(public.project_id_from_path(name))));
drop policy if exists "buyer-bills: staff or uploader can delete" on storage.objects;
create policy "buyer-bills: staff or uploader can delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'buyer-bills' and (public.is_staff()
    or (owner_id = auth.uid()::text and public.buys_for(public.project_id_from_path(name)))));

-- 6. Copy requests to the admin Enquiries list --------------------------
create or replace function public.request_to_enquiry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  co text;
  site record;
begin
  select c.name into co from public.companies c where c.id = new.company_id;
  if tg_table_name = 'offer_requests' then
    select s.name, s.record -> 'inp' ->> 'state' as st into site from public.buyer_sites s where s.id = new.site_id;
    insert into public.enquiries (name, email, company, state, capacity, need, message)
    values (coalesce(new.requester_name, 'Buyer'), coalesce(new.requester_email, ''), co, site.st, null, 'Offers wanted (buyer dashboard)',
      concat_ws(E'\n', 'Site: ' || site.name, 'How they want to pay: ' || new.pay, 'When: ' || replace(new.timing, '_', ' '), new.notes,
        'Reply on the Offers page of the buyer dashboard.'));
  else
    insert into public.enquiries (name, email, company, state, capacity, need, message)
    values (coalesce(new.requester_name, 'Partner'), coalesce(new.requester_email, ''), co, new.state, new.capacity_mw::text || ' MW',
      'Available site (partner workspace)',
      concat_ws(E'\n', coalesce('Site ' || new.site_ref, 'Any site in ' || new.state), new.message,
        'Reply on the Available sites page of the partner workspace.'));
  end if;
  return new;
end;
$$;
revoke execute on function public.request_to_enquiry() from public, anon, authenticated;
drop trigger if exists site_requests_to_enquiry on public.site_requests;
create trigger site_requests_to_enquiry after insert on public.site_requests
  for each row execute function public.request_to_enquiry();
drop trigger if exists offer_requests_to_enquiry on public.offer_requests;
create trigger offer_requests_to_enquiry after insert on public.offer_requests
  for each row execute function public.request_to_enquiry();
