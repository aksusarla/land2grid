-- Contact form limits test: run in Supabase > SQL Editor AFTER
-- supabase/migrations/20261229_enquiry_limits.sql.
--
-- Sends enquiries as a visitor, then raises an error on purpose so the
-- whole run is rolled back. Nothing is kept. The results are in the
-- error message: every line should read PASS.

create temp table t_results (n serial, test text, outcome text);
grant all on t_results to public; grant usage on sequence t_results_n_seq to public;
delete from public.enquiry_rate;

-- Runs one insert and records whether it was let in or refused.
create function pg_temp.try(p_test text, p_want text, p_sql text) returns void language plpgsql as $f$
declare got text := 'accepted';
begin
  begin execute p_sql;
  exception when others then got := sqlstate; end;
  insert into t_results(test, outcome) values (p_test, case when got = p_want then 'PASS' else 'FAIL: ' || got end);
end $f$;

set local role anon;
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.1","x-forwarded-for":"9.9.9.9"}', true);

select pg_temp.try('E1 normal enquiry', 'accepted',
  $$insert into public.enquiries (name, email, company, state, capacity, need, message) values ('A', 'a@example.com', 'Co', 'Bihar', '50', 'Ready SPVs', repeat('x', 5000))$$);
select pg_temp.try('E2 2 MB message', '23514',
  $$insert into public.enquiries (name, email, message) values ('A', 'a@example.com', repeat('x', 2000000))$$);
select pg_temp.try('E3 long name', '23514',
  $$insert into public.enquiries (name, email) values (repeat('x', 201), 'a@example.com')$$);
select pg_temp.try('E4 invalid email', '42501',
  $$insert into public.enquiries (name, email) values ('A', 'not-an-email')$$);
select pg_temp.try('E5 blank name', '42501',
  $$insert into public.enquiries (name, email) values ('  ', 'a@example.com')$$);
select pg_temp.try('E6 visitor sets the date', '42501',
  $$insert into public.enquiries (name, email, created_at) values ('A', 'a@example.com', '2020-01-01')$$);
select pg_temp.try('E7 visitor reads the rate table', '42501', 'select 1 from public.enquiry_rate');
select pg_temp.try('E8 visitor calls the rate function', '42501', 'select public.enquiries_rate_limit()');

-- E1 was the first of ten; refused ones don't count.
select pg_temp.try('E9 enquiry ' || i, 'accepted',
  $$insert into public.enquiries (name, email) values ('A', 'a@example.com')$$) from generate_series(2, 10) i;
select pg_temp.try('E10 11th from one address', 'PT429',
  $$insert into public.enquiries (name, email) values ('A', 'a@example.com')$$);
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.1","x-forwarded-for":"8.8.8.8"}', true);
select pg_temp.try('E11 made-up x-forwarded-for', 'PT429',
  $$insert into public.enquiries (name, email) values ('A', 'a@example.com')$$);
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.2"}', true);
select pg_temp.try('E12 another address', 'accepted',
  $$insert into public.enquiries (name, email) values ('A', 'a@example.com')$$);

-- After an hour the address can send again.
reset role;
update public.enquiry_rate set at = now() - interval '61 minutes';
set local role anon;
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.1"}', true);
select pg_temp.try('E13 an hour later', 'accepted',
  $$insert into public.enquiries (name, email) values ('A', 'a@example.com')$$);

-- Total across addresses.
reset role;
insert into public.enquiry_rate (addr) select 'x' || i from generate_series(1, 99) i;
set local role anon;
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.9"}', true);
select pg_temp.try('E14 over 100 in total', 'PT429',
  $$insert into public.enquiries (name, email) values ('A', 'a@example.com')$$);

-- The site screening copy runs as the database owner: not limited.
reset role;
select pg_temp.try('E15 site screening copy', 'accepted',
  $$insert into public.enquiries (name, email, message) values ('Partner', '', repeat('x', 5500))$$);

do $t$ declare r text; begin
  select string_agg(test || ': ' || outcome, E'\n' order by n) into r from t_results;
  raise exception E'RESULTS (rolled back)\n%', r;
end $t$;
