-- ---------------------------------------------------------------
-- Partner workspace: document room (December 2026)
-- ---------------------------------------------------------------
-- Real file uploads per project, in place of outside links, plus a
-- review status for each document the state roadmap asks the partner
-- for ("Documents you give" on each step). Run once in Supabase >
-- SQL Editor, after 20261212_accounts_and_access.sql. Safe to re-run.
--
-- Who can do what:
--   - staff (admin or bd, approved): everything, on every project.
--   - a partner (approved): see, download and upload files only on
--     their own company's projects; delete only files they uploaded.
--     They can read review statuses but not set them.
--   - anyone else: nothing.
-- ---------------------------------------------------------------

-- 1. Access helper ----------------------------------------------------
-- True when the signed-in, approved account may see this project's
-- private material: staff see every project, a partner sees their
-- company's.
create or replace function public.can_access_project(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_staff() or exists (
    select 1 from public.projects p
    where p.id = pid
      and p.company_id is not null
      and p.company_id = public.my_company_id()
  );
$$;
revoke execute on function public.can_access_project(uuid) from public, anon;
grant execute on function public.can_access_project(uuid) to authenticated;

-- Storage paths are <project_id>/<file>; this reads the project id out
-- of a path, or null if the first folder isn't a uuid.
create or replace function public.project_id_from_path(p text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case when split_part(p, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p, '/', 1)::uuid end;
$$;

-- 2. Storage bucket ---------------------------------------------------
-- Private: files are only reachable through short-lived signed URLs
-- that the policies below allow. 50 MB per file.
insert into storage.buckets (id, name, public, file_size_limit)
values ('project-files', 'project-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "project-files: read own projects" on storage.objects;
create policy "project-files: read own projects"
  on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and public.can_access_project(public.project_id_from_path(name)));

drop policy if exists "project-files: upload to own projects" on storage.objects;
create policy "project-files: upload to own projects"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and public.can_access_project(public.project_id_from_path(name)));

drop policy if exists "project-files: delete own uploads or staff" on storage.objects;
create policy "project-files: delete own uploads or staff"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'project-files'
    and (public.is_staff() or (owner_id = auth.uid()::text and public.can_access_project(public.project_id_from_path(name))))
  );

-- 3. File records -----------------------------------------------------
-- One row per uploaded file. Uploading a file with the same name again
-- adds a new row; the workspace shows the newest as the current
-- version and the rest as history. item_key links a file to a roadmap
-- document request ("<step id>::<document>"), or is null.
create table if not exists public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  path text not null unique,
  size bigint,
  mime text,
  item_key text check (item_key is null or length(item_key) <= 600),
  note text check (note is null or length(note) <= 1000),
  uploaded_by uuid default auth.uid() references auth.users(id) on delete set null,
  uploader_name text,
  created_at timestamptz not null default now()
);
create index if not exists project_files_project_idx on public.project_files (project_id, created_at desc);

alter table public.project_files enable row level security;
grant select, insert, delete on public.project_files to authenticated;

drop policy if exists "project_files: read own projects" on public.project_files;
create policy "project_files: read own projects"
  on public.project_files for select
  using (public.can_access_project(project_id));

drop policy if exists "project_files: add to own projects" on public.project_files;
create policy "project_files: add to own projects"
  on public.project_files for insert
  with check (
    public.can_access_project(project_id)
    and uploaded_by = auth.uid()
    and public.project_id_from_path(path) = project_id
  );

drop policy if exists "project_files: delete own uploads or staff" on public.project_files;
create policy "project_files: delete own uploads or staff"
  on public.project_files for delete
  using (public.is_staff() or (uploaded_by = auth.uid() and public.can_access_project(project_id)));

-- The uploader's name comes from their profile, not from the browser.
create or replace function public.project_files_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.uploaded_by := auth.uid();
  select coalesce(nullif(trim(p.full_name), ''), p.email) into new.uploader_name
  from public.profiles p where p.id = auth.uid();
  return new;
end;
$$;
drop trigger if exists project_files_stamp on public.project_files;
create trigger project_files_stamp
  before insert on public.project_files
  for each row execute function public.project_files_stamp();

-- 4. Review status per requested document ----------------------------
-- Staff mark each roadmap document request as accepted, needing
-- changes, or not needed for this project. No row means "not reviewed".
create table if not exists public.document_reviews (
  project_id uuid not null references public.projects(id) on delete cascade,
  item_key text not null check (length(item_key) <= 600),
  status text not null check (status in ('accepted', 'changes', 'not_needed')),
  note text check (note is null or length(note) <= 1000),
  reviewed_by uuid default auth.uid() references auth.users(id) on delete set null,
  reviewed_at timestamptz not null default now(),
  primary key (project_id, item_key)
);

alter table public.document_reviews enable row level security;
grant select, insert, update, delete on public.document_reviews to authenticated;

drop policy if exists "document_reviews: read own projects" on public.document_reviews;
create policy "document_reviews: read own projects"
  on public.document_reviews for select
  using (public.can_access_project(project_id));

drop policy if exists "document_reviews: staff can insert" on public.document_reviews;
create policy "document_reviews: staff can insert"
  on public.document_reviews for insert
  with check (public.is_staff());

drop policy if exists "document_reviews: staff can update" on public.document_reviews;
create policy "document_reviews: staff can update"
  on public.document_reviews for update
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists "document_reviews: staff can delete" on public.document_reviews;
create policy "document_reviews: staff can delete"
  on public.document_reviews for delete
  using (public.is_staff());
