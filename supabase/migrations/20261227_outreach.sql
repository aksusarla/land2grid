-- ---------------------------------------------------------------
-- Outreach: draft, approve and send emails from the website
-- (December 2026)
-- ---------------------------------------------------------------
-- Backs /workspace/outreach/ and the "outreach" Edge Function.
--
-- The contact list stays in the team's Google Sheet. These tables hold
-- only the emails, the do-not-email list and the sending settings. What
-- happens to each email is written back to the sheet's Log.
--
-- Who can do what:
--   Admin and BD (is_staff)  read, draft, edit drafts, approve, pause
--   Admin only               start sending, change the daily limit
--   Everyone else            nothing, except outreach_opt_out(), which
--                            needs the random code from an email
-- A person can never mark an email as sent, or change one after it is
-- approved: status only moves through the functions below.
--
-- Sending starts paused. Needs is_admin() and is_staff() from
-- 20261212_accounts_and_access.sql. Safe to re-run.
-- ---------------------------------------------------------------

create table if not exists public.outreach_emails (
  id uuid primary key default gen_random_uuid(),
  -- IDs from the sheet's People tab. One address can stand for several
  -- contacts, such as an agent with many listings.
  contact_ids text[] not null check (cardinality(contact_ids) between 1 and 60),
  to_email text not null check (to_email ~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$'),
  to_name text not null default '',
  contact_group text not null default '',
  subject text not null check (length(subject) between 1 and 200 and subject !~ '[\r\n]'),
  body text not null check (length(body) between 1 and 6000),
  -- Sent once if there is no answer. Null: no follow-up.
  followup_body text check (length(followup_body) between 1 and 3000),
  -- What the reviewer should check before approving.
  review_note text,
  drafted_by text not null default 'person' check (drafted_by in ('claude', 'template', 'person')),
  status text not null default 'draft' check (status in
    ('draft', 'approved', 'sending', 'sent', 'replied', 'bounced', 'opted_out', 'failed', 'cancelled', 'closed')),
  sender_name text not null default '',
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  claimed_at timestamptz,
  sent_at timestamptz,
  message_id text,
  followup_due date,
  followup_sent_at timestamptz,
  closed_at timestamptz,
  error text,
  optout_token uuid not null unique default gen_random_uuid()
);
-- One live conversation per address, however many people draft.
create unique index if not exists outreach_emails_one_live
  on public.outreach_emails (to_email) where status in ('draft', 'approved', 'sending', 'sent');
create index if not exists outreach_emails_status on public.outreach_emails (status, approved_at);

create table if not exists public.outreach_do_not_email (
  email text primary key check (email = lower(btrim(email))),
  reason text not null,
  added_at timestamptz not null default now()
);

create table if not exists public.outreach_settings (
  id int primary key default 1 check (id = 1),
  paused boolean not null default true,
  paused_reason text default 'Not started yet',
  -- Kept low on purpose. A mailbox that suddenly sends a lot looks like spam.
  daily_limit int not null default 10 check (daily_limit between 1 and 50),
  start_hour int not null default 10 check (start_hour between 0 and 23),
  end_hour int not null default 17 check (end_hour between 1 and 24),
  followup_days int not null default 6 check (followup_days between 3 and 30),
  last_run_at timestamptz,
  last_reply_check_at timestamptz,
  last_error text
);
insert into public.outreach_settings (id) values (1) on conflict do nothing;

-- Rows waiting to be written to the sheet's Log.
create table if not exists public.outreach_sheet_log (
  id bigint generated always as identity primary key,
  contact_id text not null,
  outcome text not null,
  note text not null default '',
  done_by text not null default '',
  happened_at timestamptz not null default now(),
  synced_at timestamptz
);

-- ---------------- Access ----------------

alter table public.outreach_emails enable row level security;
alter table public.outreach_do_not_email enable row level security;
alter table public.outreach_settings enable row level security;
alter table public.outreach_sheet_log enable row level security;

revoke all on public.outreach_emails, public.outreach_do_not_email,
  public.outreach_settings, public.outreach_sheet_log from anon, authenticated;
grant select on public.outreach_emails, public.outreach_do_not_email, public.outreach_settings to authenticated;
grant insert (contact_ids, to_email, to_name, contact_group, subject, body, followup_body, review_note, drafted_by)
  on public.outreach_emails to authenticated;
grant update (subject, body, followup_body) on public.outreach_emails to authenticated;
grant delete on public.outreach_emails to authenticated;

drop policy if exists "outreach_emails: staff can read" on public.outreach_emails;
create policy "outreach_emails: staff can read" on public.outreach_emails
  for select to authenticated using ((select public.is_staff()));
drop policy if exists "outreach_emails: staff can draft" on public.outreach_emails;
create policy "outreach_emails: staff can draft" on public.outreach_emails
  for insert to authenticated with check ((select public.is_staff()) and status = 'draft');
drop policy if exists "outreach_emails: staff can edit drafts" on public.outreach_emails;
create policy "outreach_emails: staff can edit drafts" on public.outreach_emails
  for update to authenticated using ((select public.is_staff()) and status = 'draft')
  with check ((select public.is_staff()) and status = 'draft');
drop policy if exists "outreach_emails: staff can discard drafts" on public.outreach_emails;
create policy "outreach_emails: staff can discard drafts" on public.outreach_emails
  for delete to authenticated using ((select public.is_staff()) and status = 'draft');
drop policy if exists "outreach_do_not_email: staff can read" on public.outreach_do_not_email;
create policy "outreach_do_not_email: staff can read" on public.outreach_do_not_email
  for select to authenticated using ((select public.is_staff()));
drop policy if exists "outreach_settings: staff can read" on public.outreach_settings;
create policy "outreach_settings: staff can read" on public.outreach_settings
  for select to authenticated using ((select public.is_staff()));

-- ---------------- Rules on every email ----------------

create or replace function public.outreach_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.to_email := lower(btrim(new.to_email));
  if exists (select 1 from public.outreach_do_not_email d where d.email = new.to_email) then
    raise exception 'do_not_email' using errcode = 'check_violation';
  end if;
  -- The email goes out in the name of the person who drafted it.
  new.sender_name := coalesce((select nullif(btrim(regexp_replace(p.full_name, '[\r\n"<>]', ' ', 'g')), '')
    from public.profiles p where p.id = new.created_by), '');
  if new.sender_name = '' then
    raise exception 'sender_name_missing' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists outreach_before_insert on public.outreach_emails;
create trigger outreach_before_insert before insert on public.outreach_emails
  for each row execute function public.outreach_before_insert();

-- Queue a line for the sheet's Log whenever something happens. The
-- outcomes are the sheet's own words (its Settings tab).
create or replace function public.outreach_after_update()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  o text;
  n text := new.subject;
begin
  if new.status = 'sent' and old.sent_at is null and new.sent_at is not null then
    o := 'Email sent';
  elsif new.status = 'sent' and old.followup_sent_at is null and new.followup_sent_at is not null then
    o := 'Email sent';
    n := 'Follow-up: ' || n;
  elsif new.status is distinct from old.status then
    o := case new.status when 'replied' then 'Reply received' when 'bounced' then 'Email bounced'
      when 'opted_out' then 'Asked not to be contacted' end;
  end if;
  if o is not null then
    insert into public.outreach_sheet_log (contact_id, outcome, note, done_by)
    select c, o, n, new.sender_name from unnest(new.contact_ids) c;
  end if;
  -- Several bad addresses in a week hurt the mailbox's reputation, so
  -- stop and let a person look.
  if new.status = 'bounced' and old.status <> 'bounced' then
    update public.outreach_settings set paused = true,
      paused_reason = 'Stopped by itself: too many emails bounced this week. Check the addresses before starting again.'
    where id = 1 and not paused and (
      select count(*) filter (where status = 'bounced') >= 3
         and count(*) filter (where status = 'bounced') > 0.05 * count(*)
      from public.outreach_emails where claimed_at > now() - interval '7 days');
  end if;
  return null;
end $$;
drop trigger if exists outreach_after_update on public.outreach_emails;
create trigger outreach_after_update after update on public.outreach_emails
  for each row execute function public.outreach_after_update();

-- ---------------- What people can do ----------------

-- p_action: approve, unapprove, close, redraft.
create or replace function public.outreach_move(p_ids uuid[], p_action text)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_staff() then raise exception 'staff_only' using errcode = '42501'; end if;
  if p_action = 'approve' then
    if exists (select 1 from public.outreach_emails e where e.id = any (p_ids)
               and (e.subject || e.body || coalesce(e.followup_body, '')) ~ '[{}]') then
      raise exception 'blanks_left' using errcode = 'check_violation';
    end if;
    update public.outreach_emails set status = 'approved', approved_by = auth.uid(), approved_at = now(), error = null
      where id = any (p_ids) and status = 'draft';
  elsif p_action = 'unapprove' then
    update public.outreach_emails set status = 'draft', approved_by = null, approved_at = null
      where id = any (p_ids) and status = 'approved';
  elsif p_action = 'close' then
    -- No follow-up will be sent.
    update public.outreach_emails set status = 'closed', closed_at = now()
      where id = any (p_ids) and status in ('sent', 'replied', 'failed', 'bounced');
  elsif p_action = 'redraft' then
    -- Only if the first email never went out.
    update public.outreach_emails set status = 'draft', error = null, approved_by = null, approved_at = null, claimed_at = null
      where id = any (p_ids) and status in ('failed', 'cancelled') and sent_at is null;
  else
    raise exception 'unknown_action';
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.outreach_block(p_email text, p_reason text default 'Added by the team')
returns void language plpgsql security definer set search_path = '' as $$
declare a text := lower(btrim(p_email));
begin
  if not public.is_staff() then raise exception 'staff_only' using errcode = '42501'; end if;
  insert into public.outreach_do_not_email (email, reason) values (a, left(p_reason, 200)) on conflict do nothing;
  update public.outreach_emails set status = 'opted_out', closed_at = now()
    where to_email = a and status in ('sent', 'sending', 'replied');
  update public.outreach_emails set status = 'cancelled', closed_at = now(), error = 'On the do-not-email list'
    where to_email = a and status in ('draft', 'approved');
end $$;

create or replace function public.outreach_configure(p_paused boolean, p_daily_limit int default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff_only' using errcode = '42501'; end if;
  if not public.is_admin() and (not p_paused or p_daily_limit is not null) then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  update public.outreach_settings set paused = p_paused,
    paused_reason = case when not p_paused then null when paused then paused_reason else 'Paused by the team' end,
    daily_limit = coalesce(p_daily_limit, daily_limit) where id = 1;
end $$;

-- The link at the foot of each email. Works signed out.
create or replace function public.outreach_opt_out(p_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare a text;
begin
  select to_email into a from public.outreach_emails where optout_token = p_token and sent_at is not null;
  if a is null then return false; end if;
  insert into public.outreach_do_not_email (email, reason) values (a, 'Used the link in an email') on conflict do nothing;
  update public.outreach_emails set status = 'opted_out', closed_at = now()
    where to_email = a and status in ('sent', 'sending', 'replied', 'closed');
  update public.outreach_emails set status = 'cancelled', closed_at = now(), error = 'Asked not to be emailed'
    where to_email = a and status in ('draft', 'approved');
  return true;
end $$;

-- ---------------- What the sender (Edge Function) can do ----------------

-- Takes the next emails to send and marks them, so two runs can never
-- send the same one. All limits are applied here.
create or replace function public.outreach_claim(p_max int, p_followups boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.outreach_settings;
  ist timestamp := now() at time zone 'Asia/Kolkata';
  today_start timestamptz := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  used int;
  room int;
  out jsonb;
begin
  select * into s from public.outreach_settings where id = 1 for update;
  -- A run that died halfway. It may have gone out, so a person decides.
  update public.outreach_emails set status = 'failed',
      error = 'Sending was interrupted. Ask the recipient or check for a reply before sending again.'
    where status = 'sending' and claimed_at < now() - interval '15 minutes';
  if s.paused then return '[]'::jsonb; end if;
  if extract(isodow from ist) > 5 or extract(hour from ist) < s.start_hour or extract(hour from ist) >= s.end_hour then
    return '[]'::jsonb;
  end if;
  -- Failed and interrupted attempts count too.
  select count(*) into used from public.outreach_emails where claimed_at >= today_start;
  room := least(p_max, s.daily_limit - used);
  if room <= 0 then return '[]'::jsonb; end if;

  with next as (
    select e.id, e.sent_at is not null as is_followup
    from public.outreach_emails e
    where not exists (select 1 from public.outreach_do_not_email d where d.email = e.to_email)
      and (e.status = 'approved'
        or (p_followups and e.status = 'sent' and e.followup_body is not null
            and e.followup_sent_at is null and e.followup_due <= ist::date))
    order by (e.status = 'sent') desc, e.approved_at
    limit room
    for update skip locked
  ), taken as (
    update public.outreach_emails e set status = 'sending', claimed_at = now(), error = null
    from next where e.id = next.id
    returning e.*, next.is_followup
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'to', to_email, 'to_name', to_name, 'subject', subject,
      'body', case when is_followup then followup_body else body end, 'followup', is_followup,
      'message_id', message_id, 'sender_name', sender_name, 'optout_token', optout_token,
      'contact_ids', contact_ids)), '[]'::jsonb)
    into out from taken;
  return out;
end $$;

-- p_result: sent, release (nothing went out, try later), bounced, failed.
create or replace function public.outreach_result(p_id uuid, p_result text, p_message_id text default null, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e public.outreach_emails;
  d int := (select followup_days from public.outreach_settings where id = 1);
begin
  select * into e from public.outreach_emails where id = p_id and status = 'sending' for update;
  if not found then return; end if;
  if p_result = 'sent' and e.sent_at is null then
    update public.outreach_emails set status = 'sent', sent_at = now(), message_id = p_message_id,
      followup_due = case when followup_body is not null then (now() at time zone 'Asia/Kolkata')::date + d end where id = p_id;
  elsif p_result = 'sent' then
    update public.outreach_emails set status = 'sent', followup_sent_at = now() where id = p_id;
  elsif p_result = 'release' then
    update public.outreach_emails set status = case when e.sent_at is null then 'approved' else 'sent' end,
      claimed_at = e.sent_at, error = left(p_error, 300) where id = p_id;
  elsif p_result in ('bounced', 'failed') then
    update public.outreach_emails set status = p_result, error = left(p_error, 300) where id = p_id;
  else
    raise exception 'unknown_result';
  end if;
end $$;

-- What came back to the mailbox, or changed in the sheet.
-- p_event: replied, bounced, opted_out, cancelled.
create or replace function public.outreach_event(p_id uuid, p_event text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a text;
begin
  if p_event = 'cancelled' then
    update public.outreach_emails set status = case when sent_at is null then 'cancelled' else 'closed' end,
      closed_at = now(), error = left(p_note, 300) where id = p_id and status in ('approved', 'sent');
    return;
  elsif p_event not in ('replied', 'bounced', 'opted_out') then
    raise exception 'unknown_event';
  end if;
  update public.outreach_emails set status = p_event, closed_at = now(), error = left(p_note, 300)
    where id = p_id and status = 'sent' returning to_email into a;
  if a is not null and p_event = 'opted_out' then
    insert into public.outreach_do_not_email (email, reason) values (a, 'Replied asking to stop') on conflict do nothing;
  end if;
end $$;

create or replace function public.outreach_note_run(p_error text, p_replies_checked boolean)
returns void language sql security definer set search_path = '' as $$
  update public.outreach_settings set last_run_at = now(), last_error = left(p_error, 500),
    last_reply_check_at = case when p_replies_checked then now() else last_reply_check_at end where id = 1;
$$;

revoke execute on function public.outreach_before_insert(), public.outreach_after_update(),
  public.outreach_move(uuid[], text), public.outreach_block(text, text), public.outreach_configure(boolean, int),
  public.outreach_opt_out(uuid), public.outreach_claim(int, boolean), public.outreach_result(uuid, text, text, text),
  public.outreach_event(uuid, text, text), public.outreach_note_run(text, boolean) from public, anon, authenticated;
grant execute on function public.outreach_move(uuid[], text), public.outreach_block(text, text),
  public.outreach_configure(boolean, int) to authenticated;
grant execute on function public.outreach_opt_out(uuid) to anon, authenticated;
grant select, update on public.outreach_emails, public.outreach_settings, public.outreach_sheet_log to service_role;
grant select on public.outreach_do_not_email to service_role;
grant execute on function public.outreach_claim(int, boolean), public.outreach_result(uuid, text, text, text),
  public.outreach_event(uuid, text, text), public.outreach_note_run(text, boolean) to service_role;

-- The ten-minute schedule that sends the emails is set up separately:
-- see docs/OUTREACH.md, step 5.
