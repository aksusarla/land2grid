-- Buyer sites: one row for each site whose power bills we analyse.
-- Run in Supabase > SQL Editor after 20261227_buyer_accounts.sql.
-- Safe to re-run.
--
-- `record` is the client record from the bill analyser, kept whole as JSON
-- (assets/bill/README.md). `measures` holds the few figures used to compare
-- one site with another, worked out by the page when the record is saved.
--
-- Who sees a row: the buyers of that company, once approved, and land2grid
-- staff. Nobody else, and that includes developers.

-- Our own test companies. Their sites never count in anyone's comparison.
alter table public.companies add column if not exists is_test boolean not null default false;

-- True when a client record has what the calculations need, in sane numbers.
-- The form checks more. This stops a bad record that skips the form.
create or replace function public.buyer_record_ok(r jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  i jsonb := r -> 'inp';
  k text;
  v jsonb;
begin
  if r ->> 'v' is distinct from '1' or jsonb_typeof(i) is distinct from 'object' or length(r::text) > 200000 then return false; end if;
  if coalesce(i ->> 'state', '') !~ '^[A-Z]{2}$' or jsonb_typeof(i -> 'monthly') is distinct from 'array' then return false; end if;
  if jsonb_array_length(i -> 'monthly') <> 12 then return false; end if;
  for v in select * from jsonb_array_elements(i -> 'monthly') loop
    if jsonb_typeof(v) = 'null' then continue; end if;
    if jsonb_typeof(v) <> 'number' or v::numeric < 0 or v::numeric > 1e10 then return false; end if;
  end loop;
  if not exists (select 1 from jsonb_array_elements(i -> 'monthly') e where case when jsonb_typeof(e) = 'number' then e::numeric > 0 else false end) then return false; end if;
  foreach k in array array['contractDemand', 'maxDemand', 'powerFactor', 'billMonth', 'billTotal', 'energyRate', 'demandRate', 'otherRate', 'taxPct',
    'roofArea', 'dieselKwh', 'outagesMonth', 'workDays', 'exchange', 'green'] loop
    v := i -> k;
    if v is null or jsonb_typeof(v) = 'null' then continue; end if;
    if jsonb_typeof(v) <> 'number' or v::numeric < 0 or v::numeric > 1e12 then return false; end if;
  end loop;
  return (i ->> 'powerFactor') is null or (i ->> 'powerFactor')::numeric between 0.5 and 1;
end $$;
revoke execute on function public.buyer_record_ok(jsonb) from public, anon;
grant execute on function public.buyer_record_ok(jsonb) to authenticated;

create table if not exists public.buyer_sites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  record jsonb not null check (public.buyer_record_ok(record)),
  measures jsonb not null default '{}'::jsonb check (jsonb_typeof(measures) = 'object' and length(measures::text) <= 4000),
  checked_at timestamptz,
  checked_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists buyer_sites_company_idx on public.buyer_sites (company_id, updated_at desc);

alter table public.buyer_sites enable row level security;
revoke all on public.buyer_sites from anon;
grant select, insert, update, delete on public.buyer_sites to authenticated;

-- Fills in who and when. A buyer's save always clears our check, and a buyer
-- can't move a site to another company.
create or replace function public.buyer_sites_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  else
    new.created_by := auth.uid();
    new.created_at := now();
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  if public.is_staff() then
    if new.checked_at is not null then
      new.checked_at := now();
      new.checked_by := auth.uid();
    else
      new.checked_by := null;
    end if;
  else
    new.checked_at := null;
    new.checked_by := null;
    if tg_op = 'UPDATE' then new.company_id := old.company_id; end if;
  end if;
  return new;
end $$;
revoke execute on function public.buyer_sites_stamp() from public, anon, authenticated;

drop trigger if exists buyer_sites_stamp on public.buyer_sites;
create trigger buyer_sites_stamp before insert or update on public.buyer_sites
  for each row execute function public.buyer_sites_stamp();

-- True when the caller is an approved buyer at this company.
create or replace function public.buys_for(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.is_approved() and public.is_buyer() and p_company = public.my_company_id(), false)
$$;
revoke execute on function public.buys_for(uuid) from public, anon;
grant execute on function public.buys_for(uuid) to authenticated;

drop policy if exists "buyer_sites: own company or staff can read" on public.buyer_sites;
create policy "buyer_sites: own company or staff can read" on public.buyer_sites
  for select to authenticated using (public.is_staff() or public.buys_for(company_id));

drop policy if exists "buyer_sites: own company or staff can add" on public.buyer_sites;
create policy "buyer_sites: own company or staff can add" on public.buyer_sites
  for insert to authenticated with check (public.is_staff() or public.buys_for(company_id));

drop policy if exists "buyer_sites: own company or staff can change" on public.buyer_sites;
create policy "buyer_sites: own company or staff can change" on public.buyer_sites
  for update to authenticated
  using (public.is_staff() or public.buys_for(company_id))
  with check (public.is_staff() or public.buys_for(company_id));

drop policy if exists "buyer_sites: staff can delete" on public.buyer_sites;
create policy "buyer_sites: staff can delete" on public.buyer_sites
  for delete to authenticated using (public.is_staff());

-- Middle values for similar sites, without saying whose they are.
-- Counts only sites our team has checked, one for each other company in the
-- same sector, never a test company, and gives a figure only when at least 5 companies have it.
-- Cost a unit also has to come from the same state, because tariffs differ.
create or replace function public.similar_sites(p_site uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me public.buyer_sites;
  least constant int := 5;
  out jsonb;
begin
  select * into me from public.buyer_sites where id = p_site;
  if me.id is null or not (public.is_staff() or public.buys_for(me.company_id)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  with peers as (
    select distinct on (s.company_id) s.record -> 'inp' ->> 'state' as state, s.measures as m
    from public.buyer_sites s
    join public.companies c on c.id = s.company_id and not c.is_test
    where s.checked_at is not null and s.company_id <> me.company_id
      and s.record -> 'inp' ->> 'sector' = me.record -> 'inp' ->> 'sector'
    order by s.company_id, s.updated_at desc
  ), vals as (
    select k, (p.m ->> k)::numeric as v
    from peers p cross join unnest(array['perUnit', 'loadFactor', 'solarShare', 'eveningShare', 'pf']) k
    where jsonb_typeof(p.m -> k) = 'number'
      and (k <> 'perUnit' or p.state = me.record -> 'inp' ->> 'state')
      and (k not in ('solarShare', 'eveningShare') or p.m -> 'profiled' = 'true'::jsonb)
  ), mids as (
    select k, round((percentile_cont(0.5) within group (order by v))::numeric, 2) as mid
    from vals group by k having count(*) >= least
  )
  select jsonb_build_object(
    'enough', (select count(*) from peers) >= least,
    'middle', coalesce((select jsonb_object_agg(k, mid) from mids), '{}'::jsonb)) into out;
  return out;
end $$;
revoke execute on function public.similar_sites(uuid) from public, anon;
grant execute on function public.similar_sites(uuid) to authenticated;
