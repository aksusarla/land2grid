-- ---------------------------------------------------------------
-- Developers see only their own company's projects (December 2026)
-- ---------------------------------------------------------------
-- Until now every approved developer or EPC could read every row of
-- public.projects: names, coordinates, land, grid and PPA status,
-- competitors' projects included. After this:
--
--   - a developer reads only projects linked to their company (the
--     Company field on the admin page's Projects tab)
--   - a developer with no company, and a project with no company, match
--     nothing
--   - staff (admin, BD) and the land, legal and finance teams still read
--     every project
--   - power buyers still read none
--
-- Documents, files, progress, reviews and updates already followed the
-- company. Visitors still get public_pipeline_summary(): project counts
-- and total MW for each state, with no names or sites.
--
-- This is a RESTRICTIVE policy: it narrows whatever the other read
-- policies allow, so running an older migration again can't reopen the
-- table.
--
-- Run once in Supabase > SQL Editor, after 20261213d_team_roles.sql and
-- 20261227_buyer_accounts.sql. Safe to re-run. Changes no data.
-- To undo: drop policy "projects: own company, staff or team" on public.projects;
-- ---------------------------------------------------------------

drop policy if exists "projects: own company, staff or team" on public.projects;
create policy "projects: own company, staff or team"
  on public.projects as restrictive for select to authenticated
  using (
    (select public.is_staff())
    or (select public.is_team())
    or company_id = (select public.my_company_id())
  );
