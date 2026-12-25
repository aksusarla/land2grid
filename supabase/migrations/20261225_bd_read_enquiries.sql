-- ---------------------------------------------------------------
-- BD can read website enquiries (December 2026)
-- ---------------------------------------------------------------
-- Approved BD accounts can read the enquiries table, so they can answer
-- new leads from the admin page's Enquiries tab. Only admins can delete
-- an enquiry; that rule ("enquiries: admins can delete") is unchanged.
--
-- Already applied to the live project on 25 December 2026.
-- Needs is_staff() from 20261212_accounts_and_access.sql. Safe to re-run.
-- ---------------------------------------------------------------

drop policy if exists "enquiries: staff can read" on public.enquiries;
create policy "enquiries: staff can read"
  on public.enquiries for select
  to authenticated
  using (public.is_staff());
