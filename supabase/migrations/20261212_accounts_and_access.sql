-- ---------------------------------------------------------------
-- Accounts and access (December 2026)
-- ---------------------------------------------------------------
-- Self-service registration for company users, with admin approval,
-- and locked-down project data. Run once in Supabase > SQL Editor,
-- after supabase/schema.sql. Safe to re-run.
--
-- What it changes:
--   1. profiles gets full name, company name, mobile number, email
--      verified, account status (pending / approved / rejected /
--      suspended), last login and timestamps. Existing accounts are
--      marked approved, so nobody already working loses access.
--   2. Sign-ups from personal email providers (gmail.com, yahoo.com,
--      outlook.com, ...) are refused by the database itself, whatever
--      the browser sends.
--   3. A new account is 'pending' and sees nothing confidential until
--      an admin (or BD, for user accounts) approves it.
--   4. Project data is no longer public. Signed-out visitors can only
--      call public_pipeline_summary(), which returns per-state totals.
--      Approved users see every project and every state workflow;
--      documents and project progress stay limited to their company.
--   5. Every status, role and company change is written to
--      account_events (an audit log only staff can read).
-- ---------------------------------------------------------------

-- 1. Profile fields --------------------------------------------------
alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists company_name text;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists email_verified boolean not null default false;
alter table public.profiles add column if not exists last_login_at timestamptz;
alter table public.profiles add column if not exists status_reason text;
alter table public.profiles add column if not exists status_changed_at timestamptz;
alter table public.profiles add column if not exists status_changed_by uuid references auth.users(id) on delete set null;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

-- status: added with existing rows set to 'approved' (they were all
-- invited by an admin), then the default flips to 'pending' for new rows.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'status'
  ) then
    alter table public.profiles add column status text not null default 'approved';
  end if;
end $$;
alter table public.profiles alter column status set default 'pending';
alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles add constraint profiles_status_check
  check (status in ('pending', 'approved', 'rejected', 'suspended'));

alter table public.profiles drop constraint if exists profiles_phone_check;
alter table public.profiles add constraint profiles_phone_check
  check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$');
alter table public.profiles drop constraint if exists profiles_full_name_len;
alter table public.profiles add constraint profiles_full_name_len
  check (full_name is null or char_length(full_name) between 2 and 120);
alter table public.profiles drop constraint if exists profiles_company_name_len;
alter table public.profiles add constraint profiles_company_name_len
  check (company_name is null or char_length(company_name) between 2 and 160);

create unique index if not exists profiles_email_lower_key on public.profiles (lower(email));

-- Backfill from auth.users for existing accounts.
update public.profiles p
set email_verified = (u.email_confirmed_at is not null),
    last_login_at = coalesce(p.last_login_at, u.last_sign_in_at)
from auth.users u
where u.id = p.id;

-- Companies can list the email domains they own (e.g. {acme.in}). The
-- admin page uses this to flag "email domain matches Acme" when a new
-- user registers, as a verification hint. It never grants access alone.
alter table public.companies add column if not exists email_domains text[] not null default '{}';

-- 2. Personal email domains ------------------------------------------
create table if not exists public.personal_email_domains (
  domain text primary key check (domain = lower(domain))
);
alter table public.personal_email_domains enable row level security;
-- No grants to anon/authenticated: only the functions below read it.
revoke all on public.personal_email_domains from anon, authenticated;

insert into public.personal_email_domains (domain) values
  -- Global webmail
  ('gmail.com'),('googlemail.com'),('yahoo.com'),('yahoo.co.in'),('yahoo.in'),('yahoo.co.uk'),
  ('ymail.com'),('rocketmail.com'),('outlook.com'),('outlook.in'),('hotmail.com'),('hotmail.co.in'),
  ('hotmail.co.uk'),('live.com'),('live.in'),('msn.com'),('icloud.com'),('me.com'),('mac.com'),
  ('aol.com'),('protonmail.com'),('proton.me'),('pm.me'),('zoho.com'),('zohomail.com'),('zohomail.in'),
  ('gmx.com'),('gmx.net'),('gmx.de'),('mail.com'),('email.com'),('yandex.com'),('yandex.ru'),
  ('mail.ru'),('tutanota.com'),('tuta.io'),('hey.com'),('fastmail.com'),('inbox.com'),('lycos.com'),
  ('hushmail.com'),('qq.com'),('163.com'),('126.com'),('sina.com'),('naver.com'),('hanmail.net'),
  ('web.de'),('libero.it'),('orange.fr'),('free.fr'),('comcast.net'),('verizon.net'),('att.net'),
  ('sbcglobal.net'),('bellsouth.net'),('btinternet.com'),('sky.com'),('rambler.ru'),('seznam.cz'),
  ('wp.pl'),('o2.pl'),('interia.pl'),
  -- India
  ('rediffmail.com'),('rediff.com'),('indiatimes.com'),('sify.com'),('in.com'),('vsnl.net'),
  ('vsnl.com'),('bsnl.in'),
  -- Disposable / throwaway
  ('mailinator.com'),('guerrillamail.com'),('10minutemail.com'),('tempmail.com'),('temp-mail.org'),
  ('yopmail.com'),('sharklasers.com'),('trashmail.com'),('getnada.com'),('dispostable.com'),
  ('maildrop.cc'),('throwawaymail.com'),('fakeinbox.com'),('mailnesia.com'),('emailondeck.com'),
  ('mintemail.com'),('spamgourmet.com'),('burnermail.io')
on conflict (domain) do nothing;

create or replace function public.email_domain(addr text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(split_part(trim(coalesce(addr, '')), '@', 2));
$$;

-- True for a personal provider, including its subdomains
-- (e.g. mail.yahoo.com).
create or replace function public.is_personal_email(addr text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.personal_email_domains d
    where public.email_domain(addr) = d.domain
       or public.email_domain(addr) like '%.' || d.domain
  );
$$;

-- What the registration form calls before submitting, so the person
-- sees a clear message. The database triggers below enforce the same
-- rule on the server, so skipping this call achieves nothing.
create or replace function public.check_signup_email(addr text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if addr is null or trim(addr) !~* '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_format');
  end if;
  if public.is_personal_email(addr) then
    return jsonb_build_object('ok', false, 'reason', 'personal_domain');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Server-side enforcement on auth.users: no account can be created, and
-- no email can be changed, to a personal address. This applies to admin
-- invites too, so staff accounts also need a company address.
create or replace function public.enforce_corporate_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.email is not null and public.is_personal_email(new.email) then
      raise exception 'personal_email_not_allowed: please register with your company email address'
        using errcode = 'check_violation';
    end if;
  else
    if new.email is distinct from old.email and new.email is not null and public.is_personal_email(new.email) then
      raise exception 'personal_email_not_allowed' using errcode = 'check_violation';
    end if;
    if new.email_change is distinct from old.email_change and coalesce(new.email_change, '') <> ''
       and public.is_personal_email(new.email_change) then
      raise exception 'personal_email_not_allowed' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_corporate_email_insert on auth.users;
create trigger enforce_corporate_email_insert
  before insert on auth.users
  for each row execute function public.enforce_corporate_email();

drop trigger if exists enforce_corporate_email_update on auth.users;
create trigger enforce_corporate_email_update
  before update of email, email_change on auth.users
  for each row execute function public.enforce_corporate_email();

-- 3. New-user profile -------------------------------------------------
-- Reads the registration details sent with sign-up (user metadata),
-- cleans them, and creates a 'pending' profile. Invalid values are
-- stored as null rather than failing the sign-up; the admin sees the
-- gap before approving.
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
begin
  if v_name is not null and char_length(v_name) < 2 then v_name := null; end if;
  if v_company is not null and char_length(v_company) < 2 then v_company := null; end if;
  if v_phone !~ '^\+[1-9][0-9]{6,14}$' or (v_phone like '+91%' and v_phone !~ '^\+91[6-9][0-9]{9}$') then
    v_phone := null;
  end if;

  insert into public.profiles (id, email, role, status, full_name, company_name, phone, email_verified)
  values (new.id, new.email, 'partner', 'pending', v_name, v_company, v_phone, new.email_confirmed_at is not null)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Keep profiles in step with auth.users: email verified, last login and
-- email address.
create or replace function public.sync_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles p
  set email_verified = (new.email_confirmed_at is not null),
      last_login_at = case when new.last_sign_in_at is distinct from old.last_sign_in_at
                           then new.last_sign_in_at else p.last_login_at end,
      email = new.email
  where p.id = new.id
    and (p.email_verified is distinct from (new.email_confirmed_at is not null)
         or new.last_sign_in_at is distinct from old.last_sign_in_at
         or p.email is distinct from new.email);
  return new;
end;
$$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update of email_confirmed_at, last_sign_in_at, email on auth.users
  for each row execute function public.sync_profile_from_auth();

-- 4. Role and status helpers ----------------------------------------
-- Every access check now also requires status = 'approved', so
-- suspending an account cuts off its data at once, even if the browser
-- still holds a valid session.
create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select status = 'approved' from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select role = 'admin' and status = 'approved' from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select role in ('admin', 'bd') and status = 'approved' from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.my_company_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select company_id from public.profiles where id = auth.uid() and status = 'approved';
$$;

create or replace function public.state_slug(s text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(regexp_replace(trim(coalesce(s, '')), '\s+', '-', 'g'));
$$;

-- 5. Projects: no longer public --------------------------------------
revoke select on public.projects from anon;
drop policy if exists "projects: anyone can read" on public.projects;
drop policy if exists "projects: approved users can read" on public.projects;
create policy "projects: approved users can read"
  on public.projects for select to authenticated
  using (public.is_approved());

-- What signed-out visitors (and pending users) get instead: per-state
-- project counts and total MW. No names, sites, coordinates or status.
create or replace function public.public_pipeline_summary()
returns table (state text, projects integer, capacity_mw numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select p.state, count(*)::integer, coalesce(sum(p.capacity), 0)
  from public.projects p
  group by p.state
  order by p.state;
$$;

-- State workflows (partner-files bucket): every approved user can read
-- every state. Staff policy stays as it is.
drop policy if exists "partner-files: partner can read own states" on storage.objects;
drop policy if exists "partner-files: approved users can read states" on storage.objects;
create policy "partner-files: approved users can read states"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'partner-files'
    and (storage.foldername(name))[1] = 'states'
    and public.is_approved()
  );

-- Documents, project progress and the partner's own company row stay
-- company-scoped through my_company_id(), which now returns null for
-- anyone not approved. No policy change needed there.

-- 6. Self-service profile edits --------------------------------------
-- Users can't update profiles directly (that would let them change
-- their own role or status). This function changes only the safe fields.
create or replace function public.update_my_profile(p_full_name text, p_phone text, p_company_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[\s\-()]', '', 'g');
  v_name text := regexp_replace(trim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_company text := regexp_replace(trim(coalesce(p_company_name, '')), '\s+', ' ', 'g');
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if char_length(v_name) not between 2 and 120 then
    raise exception 'invalid_full_name' using errcode = 'check_violation';
  end if;
  if char_length(v_company) not between 2 and 160 then
    raise exception 'invalid_company_name' using errcode = 'check_violation';
  end if;
  if v_phone !~ '^\+[1-9][0-9]{6,14}$' or (v_phone like '+91%' and v_phone !~ '^\+91[6-9][0-9]{9}$') then
    raise exception 'invalid_phone' using errcode = 'check_violation';
  end if;
  update public.profiles
  set full_name = v_name, phone = v_phone, company_name = v_company, updated_at = now()
  where id = auth.uid();
end;
$$;

-- 7. Audit log -------------------------------------------------------
create table if not exists public.account_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists account_events_user_idx on public.account_events (user_id, created_at desc);
alter table public.account_events enable row level security;
revoke all on public.account_events from anon, authenticated;
grant select on public.account_events to authenticated;
grant select, insert on public.account_events to service_role;

drop policy if exists "account_events: staff can read" on public.account_events;
create policy "account_events: staff can read"
  on public.account_events for select to authenticated
  using (public.is_staff());

create or replace function public.log_profile_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.account_events (user_id, actor_id, action, detail)
    values (new.id, auth.uid(), 'registered',
            jsonb_build_object('status', new.status, 'role', new.role));
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into public.account_events (user_id, actor_id, action, detail)
    values (new.id, auth.uid(), 'status_changed',
            jsonb_build_object('from', old.status, 'to', new.status, 'reason', new.status_reason));
  end if;
  if new.role is distinct from old.role then
    insert into public.account_events (user_id, actor_id, action, detail)
    values (new.id, auth.uid(), 'role_changed', jsonb_build_object('from', old.role, 'to', new.role));
  end if;
  if new.company_id is distinct from old.company_id then
    insert into public.account_events (user_id, actor_id, action, detail)
    values (new.id, auth.uid(), 'company_changed', jsonb_build_object('from', old.company_id, 'to', new.company_id));
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_audit on public.profiles;
create trigger profiles_audit
  after insert or update on public.profiles
  for each row execute function public.log_profile_change();

-- 8. Account approval ------------------------------------------------
-- Staff approve, reject, suspend or reinstate accounts here. BD can act
-- on user (partner) accounts only; only an admin can act on staff.
-- Nobody can change their own status.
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
  if target_role <> 'partner' and not public.is_admin() then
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

-- Status can only change through admin_set_account_status() (or the
-- service role, e.g. the admin-users Edge Function on invite). A plain
-- table update from the browser that touches status is refused, so
-- the checks above can't be skipped.
create or replace function public.guard_profile_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.status is distinct from old.status
      or new.status_changed_by is distinct from old.status_changed_by
      or new.email_verified is distinct from old.email_verified
      or new.last_login_at is distinct from old.last_login_at
      or new.verification is distinct from old.verification
      or new.verification_checked_at is distinct from old.verification_checked_at)
     and auth.uid() is not null
     and coalesce(current_setting('l2g.status_change', true), '') <> 'on' then
    raise exception 'use_admin_set_account_status' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_status on public.profiles;
create trigger profiles_guard_status
  before update on public.profiles
  for each row execute function public.guard_profile_status();

-- BD's existing direct-update policy on partner rows must not let BD
-- approve or suspend through a plain table update and skip the checks
-- above, and no one can edit their own row directly.
drop policy if exists "profiles: bd can update partner company" on public.profiles;
create policy "profiles: bd can update partner company"
  on public.profiles for update to authenticated
  using (public.is_staff() and role = 'partner' and id <> auth.uid())
  with check (role = 'partner');

-- 10. Company authenticity signals --------------------------------------
-- Filled in by the company-check Edge Function (domain age, mail server,
-- website, disposable-domain list, name match) and shown to staff on
-- admin.html. Advisory only: approval is still a person's decision.
alter table public.profiles add column if not exists verification jsonb;
alter table public.profiles add column if not exists verification_checked_at timestamptz;

-- 9. Function privileges --------------------------------------------
-- Postgres lets everyone execute new functions by default. Lock that
-- down, then grant only what each audience needs.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.sync_profile_from_auth() from public, anon, authenticated;
revoke execute on function public.enforce_corporate_email() from public, anon, authenticated;
revoke execute on function public.log_profile_change() from public, anon, authenticated;
revoke execute on function public.guard_profile_status() from public, anon, authenticated;

revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.is_approved() from public, anon;
revoke execute on function public.my_company_id() from public, anon;
revoke execute on function public.is_personal_email(text) from public, anon, authenticated;
revoke execute on function public.update_my_profile(text, text, text) from public, anon;
revoke execute on function public.admin_set_account_status(uuid, text, text) from public, anon;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_approved() to authenticated;
grant execute on function public.my_company_id() to authenticated;
grant execute on function public.update_my_profile(text, text, text) to authenticated;
grant execute on function public.admin_set_account_status(uuid, text, text) to authenticated;
grant execute on function public.check_signup_email(text) to anon, authenticated;
grant execute on function public.public_pipeline_summary() to anon, authenticated;
grant execute on function public.email_domain(text) to anon, authenticated;
