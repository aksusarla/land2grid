-- Buyer access test: run in Supabase > SQL Editor AFTER
-- supabase/migrations/20261227_buyer_accounts.sql.
--
-- It creates throwaway accounts, a company and a project, checks what a
-- buyer can and can't do, then raises an error on purpose so that the
-- whole run is rolled back. Nothing is kept. Every line in the error
-- message should read PASS. Needs at least one approved BD account.

create temp table t_results (n serial, test text, outcome text);
grant all on t_results to public; grant usage on sequence t_results_n_seq to public;
create function pg_temp.ok(t text, good boolean, got text default '') returns void language sql as
  $f$ insert into t_results(test, outcome) values (t, case when good then 'PASS' else 'FAIL ' || coalesce(got, 'null') end) $f$;
create function pg_temp.be(who text) returns void language sql as
  $f$ select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.' || who), 'role', 'authenticated')::text, true) $f$;

select set_config('t.bd', (select id::text from public.profiles where role = 'bd' and status = 'approved' limit 1), true);
select set_config('t.buyer', gen_random_uuid()::text, true);
select set_config('t.dev', gen_random_uuid()::text, true);
select set_config('t.odd', gen_random_uuid()::text, true);
select set_config('t.co', gen_random_uuid()::text, true);
select set_config('t.pj', gen_random_uuid()::text, true);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select current_setting('t.' || k)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@buyer-access-test.in',
  json_build_object('full_name', 'Test Person', 'company_name', 'Test Co', 'account_type', t)::jsonb, '{}', now(), now()
from (values ('buyer', 'buyer'), ('dev', 'partner'), ('odd', 'admin')) v(k, t);
select pg_temp.ok('B1 buyer sign-up is a pending buyer', role = 'buyer' and status = 'pending', role || '/' || status) from public.profiles where id = current_setting('t.buyer')::uuid;
select pg_temp.ok('B2 developer sign-up is a pending partner', role = 'partner' and status = 'pending', role || '/' || status) from public.profiles where id = current_setting('t.dev')::uuid;
select pg_temp.ok('B3 asking for admin gives a pending partner', role = 'partner' and status = 'pending', role || '/' || status) from public.profiles where id = current_setting('t.odd')::uuid;

-- The hardest case: the buyer's company is also set on a project.
insert into public.companies (id, name) values (current_setting('t.co')::uuid, 'Buyer access test co');
insert into public.projects (id, state, name, capacity, company_id) values (current_setting('t.pj')::uuid, 'Bihar', 'Buyer access test project', 1, current_setting('t.co')::uuid);
insert into public.project_progress (project_id, step) values (current_setting('t.pj')::uuid, 'G-01');
insert into public.documents (project_id, name, url) values (current_setting('t.pj')::uuid, 'Test', 'https://example.com');
insert into storage.objects (bucket_id, name) values ('partner-files', 'states/buyer-access-test.html'), ('project-files', current_setting('t.pj') || '/test.pdf');
grant execute on all functions in schema pg_temp to public;

-- BD approves both and links the company.
set local role authenticated;
select pg_temp.be('bd');
select public.admin_set_account_status(current_setting('t.buyer')::uuid, 'approved', null);
select public.admin_set_account_status(current_setting('t.dev')::uuid, 'approved', null);
update public.profiles set company_id = current_setting('t.co')::uuid where id in (current_setting('t.buyer')::uuid, current_setting('t.dev')::uuid);
select pg_temp.ok('B4 BD approves a buyer and links the company', status = 'approved' and company_id is not null, status) from public.profiles where id = current_setting('t.buyer')::uuid;
do $t$ begin
  update public.profiles set role = 'admin' where id = current_setting('t.buyer')::uuid;
  perform pg_temp.ok('B5 BD can''t make a buyer an admin', false, 'allowed');
exception when others then perform pg_temp.ok('B5 BD can''t make a buyer an admin', true); end $t$;

-- Buyer
select pg_temp.be('buyer');
select pg_temp.ok('B6 buyer is approved', public.is_approved());
select pg_temp.ok('B7 no projects', count(*) = 0, count(*)::text) from public.projects;
select pg_temp.ok('B8 no project progress', count(*) = 0, count(*)::text) from public.project_progress;
select pg_temp.ok('B9 no project documents', count(*) = 0, count(*)::text) from public.documents;
select pg_temp.ok('B10 no project updates', count(*) = 0, count(*)::text) from public.project_updates;
select pg_temp.ok('B11 no stored files', count(*) = 0, count(*)::text) from storage.objects;
select pg_temp.ok('B12 only their own company', count(*) = 1 and bool_and(id = current_setting('t.co')::uuid), count(*)::text) from public.companies;
select pg_temp.ok('B13 only their own profile', count(*) = 1 and bool_and(id = auth.uid()), count(*)::text) from public.profiles;
select pg_temp.ok('B14 no enquiries', count(*) = 0, count(*)::text) from public.enquiries;
select pg_temp.ok('B15 no account log', count(*) = 0, count(*)::text) from public.account_events;
do $t$ begin
  insert into public.site_screenings (state, district, capacity_mw, created_by) values ('Bihar', 'Gaya', 1, auth.uid());
  perform pg_temp.ok('B16 can''t send a site screening', false, 'allowed');
exception when insufficient_privilege then perform pg_temp.ok('B16 can''t send a site screening', true); end $t$;
do $t$ declare n int := 0; begin
  update public.profiles set role = 'partner' where id = auth.uid();
  get diagnostics n = row_count;
  perform pg_temp.ok('B17 can''t change their own role', n = 0, n::text);
exception when others then perform pg_temp.ok('B17 can''t change their own role', true); end $t$;

-- Developer
select pg_temp.be('dev');
select pg_temp.ok('B18 developer still sees their company''s projects', count(*) >= 1, count(*)::text) from public.projects;
select pg_temp.ok('B19 developer still sees own progress and files', (select count(*) from public.project_progress) = 1 and (select count(*) from storage.objects where bucket_id = 'project-files') = 1);
select pg_temp.ok('B20 developer still sees state roadmaps', count(*) >= 1, count(*)::text) from storage.objects where bucket_id = 'partner-files';
insert into public.site_screenings (state, district, capacity_mw, created_by) values ('Bihar', 'Gaya', 1, auth.uid());
select pg_temp.ok('B21 developer still sends site screenings', count(*) = 1, count(*)::text) from public.site_screenings where created_by = auth.uid();

-- Same company, so a buyer colleague must still not see that request.
select pg_temp.be('buyer');
select pg_temp.ok('B22 buyer can''t see a colleague''s screening', count(*) = 0, count(*)::text) from public.site_screenings;
reset role;

do $t$ declare r text; begin
  select string_agg(test || ' => ' || outcome, E'\n' order by n) into r from t_results;
  raise exception E'TEST RESULTS (rolled back)\n%', r;
end $t$;
