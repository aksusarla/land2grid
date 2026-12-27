-- ---------------------------------------------------------------
-- Partner workspace: landed cost (December 2026)
-- ---------------------------------------------------------------
-- landed_cost_sets  the charges for each state. No browser access at
--                   all: only the landed-cost Edge Function reads it.
-- load_profiles     load profiles people save, visible to their own
--                   company and to staff.
--
-- Run once in Supabase > SQL Editor. Safe to re-run.
-- ---------------------------------------------------------------

create table if not exists public.landed_cost_sets (
  id text primary key,
  data jsonb not null,
  audience text not null default 'staff' check (audience in ('staff', 'approved')),
  updated_at timestamptz not null default now()
);
alter table public.landed_cost_sets enable row level security;
revoke all on public.landed_cost_sets from anon, authenticated;
grant select on public.landed_cost_sets to service_role;

create table if not exists public.load_profiles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete cascade,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 80),
  months jsonb not null check (jsonb_typeof(months) = 'array' and jsonb_array_length(months) = 12 and length(months::text) <= 60000),
  created_at timestamptz not null default now()
);
create index if not exists load_profiles_company_idx on public.load_profiles (company_id, created_at desc);
alter table public.load_profiles enable row level security;
revoke all on public.load_profiles from anon, authenticated;
grant select, insert, delete on public.load_profiles to authenticated;

drop policy if exists "load_profiles: approved can insert own" on public.load_profiles;
create policy "load_profiles: approved can insert own"
  on public.load_profiles for insert to authenticated
  with check (public.is_approved() and created_by = auth.uid());

drop policy if exists "load_profiles: read own company or staff" on public.load_profiles;
create policy "load_profiles: read own company or staff"
  on public.load_profiles for select to authenticated
  using (public.is_staff() or (public.is_approved() and (created_by = auth.uid() or company_id = public.my_company_id())));

drop policy if exists "load_profiles: delete own or staff" on public.load_profiles;
create policy "load_profiles: delete own or staff"
  on public.load_profiles for delete to authenticated
  using (public.is_staff() or (public.is_approved() and created_by = auth.uid()));

-- The company comes from the person's profile, never from the browser.
create or replace function public.load_profiles_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_by := auth.uid();
  select p.company_id into new.company_id from public.profiles p where p.id = auth.uid();
  return new;
end;
$$;
revoke execute on function public.load_profiles_stamp() from public, anon, authenticated;
drop trigger if exists load_profiles_stamp on public.load_profiles;
create trigger load_profiles_stamp
  before insert on public.load_profiles
  for each row execute function public.load_profiles_stamp();
