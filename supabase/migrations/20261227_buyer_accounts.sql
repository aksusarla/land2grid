-- ---------------------------------------------------------------
-- Buyer accounts: businesses that buy power (December 2026)
-- ---------------------------------------------------------------
-- A 'buyer' is someone at a business that buys power. Until now every
-- outside account was a 'partner', and any approved partner can read
-- the whole project pipeline (names, sites, status) and every state
-- roadmap. A buyer must see none of that. They get their own dashboard
-- at /business/, and only their own company's data in it.
--
--   - signing up as "we buy power" creates a pending buyer account.
--     Anything else in that field creates a partner, as before.
--   - admin and bd approve buyers and can move an account between
--     partner and buyer. Only an admin can touch staff accounts, as
--     before.
--
-- Run once in Supabase > SQL Editor, after
-- 20261225_bd_read_enquiries.sql. Safe to re-run. Changes no existing
-- account.
-- ---------------------------------------------------------------

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'bd', 'partner', 'buyer', 'land', 'legal', 'finance'));

-- 1. Helpers -----------------------------------------------------------
-- True for a buyer whatever their status, so that using it to refuse
-- access never depends on approval.
create or replace function public.is_buyer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select role = 'buyer' from public.profiles where id = auth.uid()), false);
$$;
revoke execute on function public.is_buyer() from public, anon;
grant execute on function public.is_buyer() to authenticated;

-- 2. What a buyer can't see --------------------------------------------
-- The pipeline. Policies on documents and project_progress look projects
-- up through this same rule, so they close with it.
drop policy if exists "projects: approved users can read" on public.projects;
create policy "projects: approved users can read"
  on public.projects for select to authenticated
  using (public.is_approved() and not public.is_buyer());

-- State roadmaps.
drop policy if exists "partner-files: approved users can read states" on storage.objects;
create policy "partner-files: approved users can read states"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'partner-files'
    and (storage.foldername(name))[1] = 'states'
    and public.is_approved()
    and not public.is_buyer()
  );

-- Project files, reviews and updates, even if the buyer's company is
-- also set on a project.
create or replace function public.can_access_project(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_staff() or (not public.is_buyer() and exists (
    select 1 from public.projects p
    where p.id = pid
      and p.company_id is not null
      and p.company_id = public.my_company_id()
  ));
$$;

-- Site screening is a developer tool.
drop policy if exists "site_screenings: approved can insert own" on public.site_screenings;
create policy "site_screenings: approved can insert own"
  on public.site_screenings for insert
  with check (public.is_approved() and not public.is_buyer()
    and created_by = auth.uid() and status = 'new' and response is null);

drop policy if exists "site_screenings: read own company or staff" on public.site_screenings;
create policy "site_screenings: read own company or staff"
  on public.site_screenings for select
  using (
    public.is_staff()
    or (not public.is_buyer() and (
      (public.is_approved() and created_by = auth.uid())
      or (company_id is not null and company_id = public.my_company_id())
    ))
  );

-- 3. Sign-up -----------------------------------------------------------
-- account_type comes from the browser, so only the exact word 'buyer'
-- is acted on, and either way the account waits for approval.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := nullif(left(regexp_replace(trim(coalesce(meta->>'full_name', '')), '\s+', ' ', 'g'), 120), '');
  v_company text := nullif(left(regexp_replace(trim(coalesce(meta->>'company_name', '')), '\s+', ' ', 'g'), 160), '');
  v_phone text := regexp_replace(coalesce(meta->>'phone', ''), '[\s\-()]', '', 'g');
  v_role text := case when meta->>'account_type' = 'buyer' then 'buyer' else 'partner' end;
begin
  if v_name is not null and char_length(v_name) < 2 then v_name := null; end if;
  if v_company is not null and char_length(v_company) < 2 then v_company := null; end if;
  if v_phone !~ '^\+[1-9][0-9]{6,14}$' or (v_phone like '+91%' and v_phone !~ '^\+91[6-9][0-9]{9}$') then
    v_phone := null;
  end if;

  insert into public.profiles (id, email, role, status, full_name, company_name, phone, email_verified)
  values (new.id, new.email, v_role, 'pending', v_name, v_company, v_phone, new.email_confirmed_at is not null)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 4. Approval ----------------------------------------------------------
-- BD manages outside accounts: partners and buyers.
create or replace function public.admin_set_account_status(p_user_id uuid, p_status text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_role text;
begin
  if not public.is_staff() then
    raise exception 'staff_only' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'approved', 'rejected', 'suspended') then
    raise exception 'invalid_status' using errcode = 'check_violation';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'cannot_change_own_status' using errcode = '42501';
  end if;
  select role into target_role from public.profiles where id = p_user_id;
  if target_role is null then
    raise exception 'user_not_found' using errcode = 'no_data_found';
  end if;
  if target_role not in ('partner', 'buyer') and not public.is_admin() then
    raise exception 'admin_only_for_staff_accounts' using errcode = '42501';
  end if;
  perform set_config('l2g.status_change', 'on', true);
  update public.profiles
  set status = p_status,
      status_reason = nullif(left(trim(coalesce(p_reason, '')), 500), ''),
      status_changed_at = now(),
      status_changed_by = auth.uid(),
      updated_at = now()
  where id = p_user_id;
end;
$$;

drop policy if exists "profiles: bd can update partner company" on public.profiles;
create policy "profiles: bd can update partner company"
  on public.profiles for update to authenticated
  using (public.is_staff() and role in ('partner', 'buyer') and id <> auth.uid())
  with check (role in ('partner', 'buyer'));
