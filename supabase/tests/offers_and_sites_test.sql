-- Offers and available sites test: run in Supabase > SQL Editor AFTER
-- supabase/migrations/20261229_offers_and_available_sites.sql.
--
-- It raises an error on purpose at the end so that everything it created is
-- rolled back. Every line in the message should read PASS. Needs at least one
-- approved BD account.

create temp table t_results (n serial, test text, outcome text);
grant all on t_results to public; grant usage on sequence t_results_n_seq to public;
create function pg_temp.ok(t text, good boolean, got text default '') returns void language sql as
  $f$ insert into t_results(test, outcome) values (t, case when good then 'PASS' else 'FAIL ' || coalesce(got, 'null') end) $f$;
create function pg_temp.id(k text) returns uuid language sql as $f$ select md5('offers-test-' || k)::uuid $f$;
create function pg_temp.be(who uuid) returns void language sql as
  $f$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true) $f$;
create function pg_temp.try(q text) returns text language plpgsql as
  $f$ declare n int; begin execute q; get diagnostics n = row_count; return 'rows=' || n; exception when others then return sqlerrm; end $f$;

select set_config('t.bd', (select id::text from public.profiles where role = 'bd' and status = 'approved' limit 1), true);
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select pg_temp.id(k), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@offers-test.in',
  json_build_object('full_name', 'Test Person', 'company_name', 'Test Co', 'account_type', t)::jsonb, '{}', now(), now()
from (values ('b1', 'buyer'), ('b2', 'buyer'), ('d1', 'partner'), ('d2', 'partner'), ('wait', 'partner')) v(k, t);
insert into public.companies (id, name) select pg_temp.id(k), 'Offers test ' || k from unnest(array['cb1', 'cb2', 'cd1', 'cd2']) k;
insert into public.projects (id, state, name, capacity, land, connectivity, ppa, latitude, longitude, company_id, listed) values
  (pg_temp.id('mine'), 'Bihar', 'Mine', 50, 'Identified, under DD', 'Applied', 'Captive Consumer', 25, 85, pg_temp.id('cd1'), false),
  (pg_temp.id('open'), 'Uttar Pradesh', 'Secret name', 75, 'Identified, under DD', '132 kV Secretpur GSS, 2 km', 'Under discussion', 25, 79, null, true),
  (pg_temp.id('hidden'), 'Punjab', 'Hidden', 40, 'x', 'x', 'x', 30, 75, null, false),
  (pg_temp.id('taken'), 'Assam', 'Taken', 40, 'x', 'x', 'x', 26, 92, pg_temp.id('cd2'), true);
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
select pg_temp.be(current_setting('t.bd')::uuid);
select public.admin_set_account_status(pg_temp.id(k), 'approved', null) from unnest(array['b1', 'b2', 'd1', 'd2']) k;
update public.profiles set company_id = pg_temp.id(c) from (values ('b1', 'cb1'), ('b2', 'cb2'), ('d1', 'cd1'), ('d2', 'cd2')) v(k, c) where id = pg_temp.id(v.k);
insert into public.buyer_sites (id, company_id, name, record) values (pg_temp.id('s1'), pg_temp.id('cb1'), 'Mill',
  jsonb_build_object('v', 1, 'inp', jsonb_build_object('state', 'AP', 'monthly', array_fill(1000, array[12]))));
select pg_temp.ok('A1 staff see every project', count(*) = 4, count(*)::text) from public.projects where id in (pg_temp.id('mine'), pg_temp.id('open'), pg_temp.id('hidden'), pg_temp.id('taken'));

-- Developer
select pg_temp.be(pg_temp.id('d1'));
select pg_temp.ok('A2 a developer reads only its own projects', count(*) = 1 and bool_and(id = pg_temp.id('mine')), count(*)::text) from public.projects;
select pg_temp.ok('A3 it sees the listed site and not hidden or taken ones',
  bool_or(id = pg_temp.id('open')) and not bool_or(id in (pg_temp.id('hidden'), pg_temp.id('taken'), pg_temp.id('mine'))), string_agg(state, ',')) from public.available_sites();
select pg_temp.ok('A4 no name or substation in what it sees', to_jsonb(s)::text !~* 'secret|132 kV|2 km', to_jsonb(s)::text) from public.available_sites() s where id = pg_temp.id('open');
select pg_temp.ok('A5 it can ask about the site', x = 'rows=1', x) from pg_temp.try(format('insert into public.site_requests (project_id, state, status, response) values (%L, ''Wrong'', ''closed'', ''x'')', pg_temp.id('open'))) x;
select pg_temp.ok('A6 state, MW, company and status come from the database', state = 'Uttar Pradesh' and capacity_mw = 75 and company_id = pg_temp.id('cd1') and status = 'new' and response is null) from public.site_requests where project_id = pg_temp.id('open');
select pg_temp.ok('A7 it can''t ask about a hidden site', x = 'site_not_available', x) from pg_temp.try(format('insert into public.site_requests (project_id, state) values (%L, ''Punjab'')', pg_temp.id('hidden'))) x;
select pg_temp.ok('A8 it can ask about a state', x = 'rows=1', x) from pg_temp.try('insert into public.site_requests (state, capacity_mw) values (''Punjab'', 40)') x;
select pg_temp.ok('A9 it can''t answer its own request', x = 'rows=0', x) from pg_temp.try('update public.site_requests set status = ''shared''') x;
select pg_temp.ok('A10 it can''t list a site', x = 'rows=0', x) from pg_temp.try('update public.projects set listed = true') x;
select pg_temp.ok('A11 it sees no bills or offers', (select count(*) from public.offer_requests) + (select count(*) from public.buyer_bills) = 0);
select pg_temp.ok('A12 it can''t ask for offers', x like '%row-level security%', x) from pg_temp.try(format('insert into public.offer_requests (site_id, company_id, pay) values (%L, %L, ''own'')', pg_temp.id('s1'), pg_temp.id('cd1'))) x;
select pg_temp.be(pg_temp.id('d2'));
select pg_temp.ok('A13 another developer doesn''t see the requests', count(*) = 0, count(*)::text) from public.site_requests;
select pg_temp.be(pg_temp.id('wait'));
select pg_temp.ok('A14 a waiting account sees no sites', count(*) = 0, count(*)::text) from public.available_sites();

-- Buyer
select pg_temp.be(pg_temp.id('b1'));
select pg_temp.ok('B1 a buyer sees no projects or sites', (select count(*) from public.projects) + (select count(*) from public.available_sites()) = 0);
select pg_temp.ok('B2 it can ask for offers', x = 'rows=1', x) from pg_temp.try(format('insert into public.offer_requests (site_id, company_id, pay, status) values (%L, %L, ''developer'', ''ready'')', pg_temp.id('s1'), pg_temp.id('cb2'))) x;
select pg_temp.ok('B3 company and status come from the database', company_id = pg_temp.id('cb1') and status = 'new') from public.offer_requests where site_id = pg_temp.id('s1');
select pg_temp.ok('B4 only one open request for a site', x like '%duplicate key%', x) from pg_temp.try(format('insert into public.offer_requests (site_id, company_id, pay) values (%L, %L, ''own'')', pg_temp.id('s1'), pg_temp.id('cb1'))) x;
select pg_temp.ok('B5 it can''t change the request', x = 'rows=0', x) from pg_temp.try('update public.offer_requests set status = ''ready''') x;
select pg_temp.ok('B6 it can add a bill', x = 'rows=1', x) from pg_temp.try(format('insert into public.buyer_bills (company_id, name, path) values (%L, ''a.pdf'', %L)', pg_temp.id('cb1'), pg_temp.id('cb1') || '/1-a.pdf')) x;
select pg_temp.ok('B7 not under another company', x like '%row-level security%', x) from pg_temp.try(format('insert into public.buyer_bills (company_id, name, path) values (%L, ''a.pdf'', %L)', pg_temp.id('cb2'), pg_temp.id('cb2') || '/1-a.pdf')) x;
select pg_temp.ok('B8 not pointing at another company''s file', x like '%row-level security%', x) from pg_temp.try(format('insert into public.buyer_bills (company_id, name, path) values (%L, ''a.pdf'', %L)', pg_temp.id('cb1'), pg_temp.id('cb2') || '/1-b.pdf')) x;
select pg_temp.ok('B9 it can upload to its own folder', x = 'rows=1', x) from pg_temp.try(format('insert into storage.objects (bucket_id, name) values (''buyer-bills'', %L)', pg_temp.id('cb1') || '/1-a.pdf')) x;
select pg_temp.ok('B10 and not to another', x like '%row-level security%', x) from pg_temp.try(format('insert into storage.objects (bucket_id, name) values (''buyer-bills'', %L)', pg_temp.id('cb2') || '/1-a.pdf')) x;
select pg_temp.be(pg_temp.id('b2'));
select pg_temp.ok('B11 another buyer sees none of it', (select count(*) from public.offer_requests) + (select count(*) from public.buyer_bills) + (select count(*) from storage.objects where bucket_id = 'buyer-bills') = 0);

-- Staff
select pg_temp.be(current_setting('t.bd')::uuid);
select pg_temp.ok('C1 staff can reply', x = 'rows=1', x) from pg_temp.try(format('update public.offer_requests set status = ''mandate'', response = ''Hello'' where site_id = %L', pg_temp.id('s1'))) x;
select pg_temp.ok('C2 all three requests reached Enquiries', count(*) = 3, count(*)::text) from public.enquiries where email like '%@offers-test.in';
reset role;
do $$ declare r text; begin select string_agg(outcome || '  ' || test, E'\n' order by n) into r from t_results; raise exception E'Results (rolled back):\n%', r; end $$;
