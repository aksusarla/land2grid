-- ---------------------------------------------------------------
-- Partner workspace: updates feed and weekly email digest (Dec 2026)
-- ---------------------------------------------------------------
-- A running log of what changed on each project, written by the
-- database itself whenever something happens, so nobody has to
-- remember to post it:
--   - step:   the project's current roadmap step was set or changed
--   - status: the project's badge, land, grid or PPA status changed
--   - file:   someone uploaded a file to the document room
--   - review: staff accepted a document, asked for changes, or marked
--             it not needed
--   - note:   a written update from the land2grid team
-- Plus each user's notification settings (weekly email on or off) and
-- when they last opened the feed.
--
-- Run once in Supabase > SQL Editor, after
-- 20261213_workspace_documents.sql. Safe to re-run.
-- ---------------------------------------------------------------

-- 1. Feed --------------------------------------------------------------
create table if not exists public.project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  kind text not null check (kind in ('step', 'status', 'file', 'review', 'note')),
  title text not null check (length(title) between 1 and 300),
  body text check (body is null or length(body) <= 4000),
  meta jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  author_name text,
  created_at timestamptz not null default now()
);
create index if not exists project_updates_project_idx on public.project_updates (project_id, created_at desc);
create index if not exists project_updates_created_idx on public.project_updates (created_at desc);

alter table public.project_updates enable row level security;
grant select, insert, delete on public.project_updates to authenticated;

drop policy if exists "project_updates: read own projects" on public.project_updates;
create policy "project_updates: read own projects"
  on public.project_updates for select
  using (public.can_access_project(project_id));

-- Only staff post by hand, and only notes; the other kinds come from
-- the triggers below.
drop policy if exists "project_updates: staff can post notes" on public.project_updates;
create policy "project_updates: staff can post notes"
  on public.project_updates for insert
  with check (public.is_staff() and kind = 'note');

drop policy if exists "project_updates: staff can delete" on public.project_updates;
create policy "project_updates: staff can delete"
  on public.project_updates for delete
  using (public.is_staff());

create or replace function public.project_updates_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
    select coalesce(nullif(trim(p.full_name), ''), p.email) into new.author_name
    from public.profiles p where p.id = auth.uid();
  end if;
  return new;
end;
$$;
drop trigger if exists project_updates_stamp on public.project_updates;
create trigger project_updates_stamp
  before insert on public.project_updates
  for each row execute function public.project_updates_stamp();

-- 2. Automatic entries ------------------------------------------------
-- Step changes. The roadmap's step titles live in the published
-- roadmap files, not the database, so the entry stores the step ids
-- in meta and the workspace shows the titles.
create or replace function public.log_progress_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_step text := case when tg_op = 'UPDATE' then old.step end;
begin
  if new.step is not distinct from old_step then return new; end if;
  insert into public.project_updates (project_id, kind, title, meta)
  values (
    new.project_id, 'step',
    case when new.step is null then 'Current step cleared' else 'Moved to step ' || new.step end,
    jsonb_build_object('step', new.step, 'from', old_step)
  );
  return new;
end;
$$;
drop trigger if exists log_progress_change on public.project_progress;
create trigger log_progress_change
  after insert or update of step on public.project_progress
  for each row execute function public.log_progress_change();

-- Status fields on the project card.
create or replace function public.log_project_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  f record;
begin
  for f in
    select * from (values
      ('Stage', old.badge, new.badge),
      ('Land', old.land, new.land),
      ('Grid connectivity', old.connectivity, new.connectivity),
      ('Power purchase (PPA)', old.ppa, new.ppa)
    ) as v(label, before, after)
  loop
    if f.after is distinct from f.before then
      insert into public.project_updates (project_id, kind, title, meta)
      values (new.id, 'status', f.label || ': ' || coalesce(f.after, 'Not set'),
              jsonb_build_object('field', f.label, 'from', f.before, 'to', f.after));
    end if;
  end loop;
  return new;
end;
$$;
drop trigger if exists log_project_status on public.projects;
create trigger log_project_status
  after update of badge, land, connectivity, ppa on public.projects
  for each row execute function public.log_project_status();

-- Uploads.
create or replace function public.log_file_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.project_updates (project_id, kind, title, meta)
  values (new.project_id, 'file',
          coalesce(new.uploader_name, 'Someone') || ' uploaded ' || new.name,
          jsonb_build_object('file_id', new.id, 'name', new.name, 'item_key', new.item_key));
  return new;
end;
$$;
drop trigger if exists log_file_upload on public.project_files;
create trigger log_file_upload
  after insert on public.project_files
  for each row execute function public.log_file_upload();

-- Reviews.
create or replace function public.log_document_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item text := nullif(split_part(new.item_key, '::', 2), '');
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status and new.note is not distinct from old.note then
    return new;
  end if;
  insert into public.project_updates (project_id, kind, title, body, meta)
  values (new.project_id, 'review',
          case new.status
            when 'accepted' then 'Accepted: '
            when 'changes' then 'Changes asked: '
            else 'Not needed: ' end || coalesce(item, new.item_key),
          new.note,
          jsonb_build_object('item_key', new.item_key, 'status', new.status));
  return new;
end;
$$;
drop trigger if exists log_document_review on public.document_reviews;
create trigger log_document_review
  after insert or update on public.document_reviews
  for each row execute function public.log_document_review();

-- 3. Notification settings --------------------------------------------
create table if not exists public.notification_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  weekly_digest boolean not null default true,
  feed_seen_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.notification_prefs enable row level security;
grant select, insert, update on public.notification_prefs to authenticated;

drop policy if exists "notification_prefs: own row" on public.notification_prefs;
create policy "notification_prefs: own row"
  on public.notification_prefs for all
  using (user_id = auth.uid() and public.is_approved())
  with check (user_id = auth.uid() and public.is_approved());

-- 4. Weekly digest schedule -------------------------------------------
-- The email itself is sent by the "weekly-digest" Edge Function
-- (supabase/functions/weekly-digest). To run it every Monday at
-- 09:00 IST (03:30 UTC), deploy the function, set its secrets (see
-- docs/PARTNER_WORKSPACE.md), then run this block once with your own
-- project URL and DIGEST_SECRET filled in. It needs the pg_cron and
-- pg_net extensions (Database > Extensions).
--
--   select cron.schedule('weekly-digest', '30 3 * * 1', $job$
--     select net.http_post(
--       url := 'https://<project-ref>.supabase.co/functions/v1/weekly-digest',
--       headers := jsonb_build_object('Content-Type', 'application/json',
--                                     'x-digest-secret', '<DIGEST_SECRET>'),
--       body := '{}'::jsonb
--     );
--   $job$);
--
-- To stop it: select cron.unschedule('weekly-digest');
