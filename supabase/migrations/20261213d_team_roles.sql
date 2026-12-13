-- ---------------------------------------------------------------
-- Internal team roles: land, legal, finance (December 2026)
-- ---------------------------------------------------------------
-- land2grid's own land, legal and finance people sign in with one of
-- these roles. They see every project broadly (the project list, the
-- current roadmap step and project updates) and, in the roadmap
-- viewer, only their team's slice of each roadmap. They don't get
-- partner documents, shared files, site screenings, company or account
-- details, or the admin page: those stay with admin and bd.
--
-- Run once in Supabase > SQL Editor, after
-- 20261213c_workspace_screening.sql. Safe to re-run.
-- ---------------------------------------------------------------

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'bd', 'partner', 'land', 'legal', 'finance'));

-- is_team(): an approved land, legal or finance team member.
create or replace function public.is_team()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select role in ('land', 'legal', 'finance') and status = 'approved'
    from public.profiles where id = auth.uid()), false);
$$;
revoke execute on function public.is_team() from public, anon;
grant execute on function public.is_team() to authenticated;

-- Where each project stands, across all projects.
drop policy if exists "project_progress: team can read" on public.project_progress;
create policy "project_progress: team can read"
  on public.project_progress for select to authenticated
  using (public.is_team());

-- Project updates, across all projects.
drop policy if exists "project_updates: team can read" on public.project_updates;
create policy "project_updates: team can read"
  on public.project_updates for select to authenticated
  using (public.is_team());

