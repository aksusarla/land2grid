-- ---------------------------------------------------------------
-- Contact form: length limits, email check and rate limit (December 2026)
-- ---------------------------------------------------------------
-- Anyone can insert into public.enquiries with the public key; that is
-- how the contact form works. Until now the table took any size of
-- text, any "email", and any number of rows. This adds:
--
--  1. a maximum length on every column
--  2. a check that a visitor's email looks like an email
--  3. visitors can fill in the form's own fields only, so they can't
--     choose a row's id or date
--  4. at most 10 enquiries an hour from one internet address, and 100
--     an hour in total. Over that, the API answers 429 and the form asks
--     the person to email instead.
--
-- 2, 3 and 4 apply to what a visitor or signed-in user sends directly.
-- The copy that a site screening request makes (site_screenings_to_enquiry)
-- is not affected.
--
-- To count, the sender's internet address is kept in
-- public.enquiry_rate, which only the database itself can read. Rows
-- older than an hour are deleted when the next enquiry arrives.
--
-- Run once in Supabase > SQL Editor, after schema.sql. Safe to re-run.
-- Running schema.sql again afterwards undoes 2 and 3, so run this after it.
-- It fails, and changes nothing, if a saved enquiry is over a limit.
-- ---------------------------------------------------------------

begin;

-- 1. Lengths. The form allows 5,000 characters of message; the rest is
-- room for the line it adds, and for the longest site screening copy.
alter table public.enquiries drop constraint if exists enquiries_lengths;
alter table public.enquiries add constraint enquiries_lengths check (
  char_length(name) <= 200
  and char_length(email) <= 254
  and (company is null or char_length(company) <= 200)
  and (state is null or char_length(state) <= 200)
  and (capacity is null or char_length(capacity) <= 100)
  and (need is null or char_length(need) <= 100)
  and (message is null or char_length(message) <= 6000)
);

-- 2. Email and name, on the insert rule rather than the table, so the
-- site screening copy still works for an account with no email saved.
drop policy if exists "enquiries: anyone can submit" on public.enquiries;
create policy "enquiries: anyone can submit"
  on public.enquiries for insert
  to anon, authenticated
  with check (
    char_length(trim(name)) > 0
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  );

-- 3. Only the form's own columns.
revoke insert, update on public.enquiries from anon, authenticated;
grant insert (name, email, company, state, capacity, need, message)
  on public.enquiries to anon, authenticated;

-- 4. Rate limit.
create table if not exists public.enquiry_rate (
  addr text not null,
  at timestamptz not null default now()
);
create index if not exists enquiry_rate_at_idx on public.enquiry_rate (at);
alter table public.enquiry_rate enable row level security;
revoke all on public.enquiry_rate from public, anon, authenticated;

create or replace function public.enquiries_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
  -- cf-connecting-ip is set by Supabase's gateway. The first entry of
  -- x-forwarded-for can be made up by the sender, so it's only a fallback.
  a text := left(coalesce(h ->> 'cf-connecting-ip', trim(split_part(h ->> 'x-forwarded-for', ',', 1)), 'unknown'), 64);
  from_addr int;
  in_all int;
begin
  -- One at a time, so a burst sent in parallel is counted properly.
  perform pg_advisory_xact_lock(hashtext('enquiries_rate_limit'));
  delete from public.enquiry_rate where at < now() - interval '1 hour';
  select count(*) filter (where addr = a), count(*) into from_addr, in_all from public.enquiry_rate;
  if from_addr >= 10 or in_all >= 100 then
    raise exception 'too_many_enquiries' using errcode = 'PT429';
  end if;
  insert into public.enquiry_rate (addr) values (a);
  return new;
end;
$$;
revoke execute on function public.enquiries_rate_limit() from public, anon, authenticated;

drop trigger if exists enquiries_rate_limit on public.enquiries;
create trigger enquiries_rate_limit
  before insert on public.enquiries
  for each row
  when (current_user in ('anon', 'authenticated'))
  execute function public.enquiries_rate_limit();

commit;
