-- Own projects test: run in Supabase > SQL Editor AFTER
-- supabase/migrations/20261229b_own_projects_only.sql.
--
-- Two competing developers, one with no company, a land team member, a
-- buyer and staff. It ends with an error on purpose, so the whole run is
-- rolled back and nothing is kept. Every line should read PASS. Needs at
-- least one approved BD and one approved admin account.

create temp table t_results (n serial, test text, outcome text);
grant all on t_results to public; grant usage on sequence t_results_n_seq to public;
create function pg_temp.ok(t text, good boolean, got text default '') returns void language sql as
  $f$ insert into t_results(test, outcome) values (t, case when good then 'PASS' else 'FAIL ' || coalesce(got, 'null') end) $f$;
create function pg_temp.be(who text) returns void language sql as
  $f$ select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.' || who), 'role', 'authenticated')::text, true) $f$;
-- The test projects this account can read, as letters.
create function pg_temp.sees() returns text language sql as
  $f$ select coalesce(string_agg(right(name, 1), '' order by name), '') from public.projects where name like 'Own projects test _' $f$;
grant execute on all functions in schema pg_temp to public;

select set_config('t.bd', (select id::text from public.profiles where role = 'bd' and status = 'approved' limit 1), true),
       set_config('t.admin', (select id::text from public.profiles where role = 'admin' and status = 'approved' limit 1), true),
       set_config('t.total', (select count(*)::text from public.projects), true);
select set_config('t.' || k, gen_random_uuid()::text, true)
from unnest(array['deva', 'devb', 'devnone', 'land', 'buyer', 'coa', 'cob', 'pa', 'pb', 'pn']) k;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select current_setting('t.' || k)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@own-projects-test.in',
  json_build_object('full_name', 'Test Person', 'company_name', 'Test Co')::jsonb, '{}', now(), now()
from unnest(array['deva', 'devb', 'devnone', 'land', 'buyer']) k;
insert into public.companies (id, name) values (current_setting('t.coa')::uuid, 'Own projects test co A'), (current_setting('t.cob')::uuid, 'Own projects test co B');
insert into public.projects (id, state, name, capacity, company_id) values
  (current_setting('t.pa')::uuid, 'Bihar', 'Own projects test A', 1, current_setting('t.coa')::uuid),
  (current_setting('t.pb')::uuid, 'Bihar', 'Own projects test B', 1, current_setting('t.cob')::uuid),
  (current_setting('t.pn')::uuid, 'Bihar', 'Own projects test N', 1, null);
insert into public.project_progress (project_id, step) select current_setting('t.' || k)::uuid, 'G-01' from unnest(array['pa', 'pb', 'pn']) k;
insert into public.documents (project_id, name, url) select current_setting('t.' || k)::uuid, 'Own projects test', 'https://example.com' from unnest(array['pa', 'pb', 'pn']) k;

set local role authenticated;
select pg_temp.be('admin');
select public.admin_set_account_status(current_setting('t.' || k)::uuid, 'approved', null) from unnest(array['deva', 'devb', 'devnone', 'land', 'buyer']) k;
update public.profiles set company_id = current_setting('t.coa')::uuid where id = current_setting('t.deva')::uuid;
update public.profiles set company_id = current_setting('t.cob')::uuid where id = current_setting('t.devb')::uuid;
update public.profiles set role = 'land' where id = current_setting('t.land')::uuid;
update public.profiles set role = 'buyer', company_id = current_setting('t.coa')::uuid where id = current_setting('t.buyer')::uuid;

select pg_temp.be('deva');
select pg_temp.ok('O1 developer A sees only A', pg_temp.sees() = 'A', pg_temp.sees());
select pg_temp.ok('O2 and nothing else in the table', count(*) = 1, count(*)::text) from public.projects;
select pg_temp.ok('O3 can''t open B by its id', count(*) = 0, count(*)::text) from public.projects where id = current_setting('t.pb')::uuid;
select pg_temp.ok('O4 progress: A only', count(*) = 1 and bool_and(project_id = current_setting('t.pa')::uuid), count(*)::text) from public.project_progress;
select pg_temp.ok('O5 documents: A only', count(*) = 1 and bool_and(project_id = current_setting('t.pa')::uuid), count(*)::text) from public.documents;
select pg_temp.ok('O6 updates: A only', coalesce(bool_and(project_id = current_setting('t.pa')::uuid), false), count(*)::text) from public.project_updates;
select pg_temp.ok('O7 can''t reach B through can_access_project', not public.can_access_project(current_setting('t.pb')::uuid));
do $t$ declare n int; begin
  update public.projects set company_id = current_setting('t.coa')::uuid where id = current_setting('t.pb')::uuid;
  get diagnostics n = row_count;
  perform pg_temp.ok('O8 can''t claim B', n = 0, n::text);
exception when others then perform pg_temp.ok('O8 can''t claim B', true); end $t$;
do $t$ declare n int; begin
  update public.profiles set company_id = current_setting('t.cob')::uuid where id = auth.uid();
  get diagnostics n = row_count;
  perform pg_temp.ok('O9 can''t move to company B', n = 0, n::text);
exception when others then perform pg_temp.ok('O9 can''t move to company B', true); end $t$;

select pg_temp.be('devb');
select pg_temp.ok('O10 developer B sees only B', pg_temp.sees() = 'B', pg_temp.sees());
select pg_temp.be('devnone');
select pg_temp.ok('O11 developer with no company sees none', count(*) = 0, count(*)::text) from public.projects;
select pg_temp.be('buyer');
select pg_temp.ok('O12 buyer sees none, even for their company', count(*) = 0, count(*)::text) from public.projects;
select pg_temp.be('land');
select pg_temp.ok('O13 land team sees every project', count(*) = current_setting('t.total')::int + 3, count(*)::text) from public.projects;
select pg_temp.be('bd');
select pg_temp.ok('O14 BD sees every project', count(*) = current_setting('t.total')::int + 3, count(*)::text) from public.projects;
do $t$ declare n int; begin
  update public.projects set land = 'Test' where id = current_setting('t.pn')::uuid returning 1 into n;
  perform pg_temp.ok('O15 BD can still edit a project with no company', n = 1, n::text);
end $t$;
select pg_temp.be('admin');
select pg_temp.ok('O16 admin sees every project', count(*) = current_setting('t.total')::int + 3, count(*)::text) from public.projects;
select public.admin_set_account_status(current_setting('t.deva')::uuid, 'suspended', null);
select pg_temp.be('deva');
select pg_temp.ok('O17 suspended developer sees none', count(*) = 0, count(*)::text) from public.projects;

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $t$ begin
  perform 1 from public.projects limit 1;
  perform pg_temp.ok('O18 visitor can''t read projects', false, 'allowed');
exception when insufficient_privilege then perform pg_temp.ok('O18 visitor can''t read projects', true); end $t$;
select pg_temp.ok('O19 visitor still gets the state totals', sum(projects) = current_setting('t.total')::int + 3, sum(projects)::text) from public.public_pipeline_summary();
reset role;

do $t$ declare r text; begin
  select string_agg(test || ' => ' || outcome, E'\n' order by n) into r from t_results;
  raise exception E'TEST RESULTS (rolled back)\n%', r;
end $t$;
