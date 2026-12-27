-- Buyer sites test: run in Supabase > SQL Editor AFTER
-- supabase/migrations/20261228_buyer_sites.sql.
--
-- It raises an error on purpose at the end so that everything it created is
-- rolled back. Every line in the message should read PASS. Needs at least one
-- approved BD account.

create temp table t_results (n serial, test text, outcome text);
grant all on t_results to public; grant usage on sequence t_results_n_seq to public;
create function pg_temp.ok(t text, good boolean, got text default '') returns void language sql as
  $f$ insert into t_results(test, outcome) values (t, case when good then 'PASS' else 'FAIL ' || coalesce(got, 'null') end) $f$;
create function pg_temp.id(k text) returns uuid language sql as $f$ select md5('buyer-sites-test-' || k)::uuid $f$;
create function pg_temp.be(who uuid) returns void language sql as
  $f$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true) $f$;
create function pg_temp.rec(sector text, state text default 'AP') returns jsonb language sql as
  $f$ select jsonb_build_object('v', 1, 'inp', jsonb_build_object('sector', sector, 'state', state, 'monthly', array_fill(1000, array[12]))) $f$;
-- Runs one statement as the current user: 'rows=N' or the error.
create function pg_temp.try(q text) returns text language plpgsql as
  $f$ declare n int; begin execute q; get diagnostics n = row_count; return 'rows=' || n; exception when others then return sqlerrm; end $f$;

select set_config('t.bd', (select id::text from public.profiles where role = 'bd' and status = 'approved' limit 1), true);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select pg_temp.id(k), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@buyer-sites-test.in',
  json_build_object('full_name', 'Test Person', 'company_name', 'Test Co', 'account_type', t)::jsonb, '{}', now(), now()
from (values ('b1', 'buyer'), ('b2', 'buyer'), ('wait', 'buyer'), ('dev', 'partner')) v(k, t);
insert into public.companies (id, name) select pg_temp.id('co' || g), 'Buyer sites test ' || g from generate_series(1, 7) g;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
select pg_temp.be(current_setting('t.bd')::uuid);
select public.admin_set_account_status(pg_temp.id(k), 'approved', null) from unnest(array['b1', 'b2', 'dev']) k;
update public.profiles set company_id = pg_temp.id(c) from (values ('b1', 'co1'), ('b2', 'co2'), ('wait', 'co1'), ('dev', 'co1')) v(k, c) where id = pg_temp.id(v.k);

-- Buyer 1 adds a site, and tries to mark it checked.
select pg_temp.be(pg_temp.id('b1'));
insert into public.buyer_sites (id, company_id, name, record, measures, checked_at) values (pg_temp.id('s1'), pg_temp.id('co1'), 'Mill 1', pg_temp.rec('textile'), '{"perUnit": 7.5}', now());
select pg_temp.ok('S1 buyer adds a site and it is not marked as checked', checked_at is null and created_by = pg_temp.id('b1')) from public.buyer_sites where id = pg_temp.id('s1');
select pg_temp.ok('S2 buyer can''t add a site to another company', x like '%row-level security%', x) from pg_temp.try(format('insert into public.buyer_sites (company_id, name, record) values (%L, ''x'', pg_temp.rec(''textile''))', pg_temp.id('co2'))) x;
select pg_temp.ok('S3 a record without a version is refused', x like '%check constraint%', x) from pg_temp.try(format('insert into public.buyer_sites (company_id, name, record) values (%L, ''x'', ''{"inp":{}}'')', pg_temp.id('co1'))) x;
select pg_temp.ok('S3b unusable figures are refused', bool_and(x like '%check constraint%'), string_agg(x, ' | ')) from
  unnest(array['{"state":"AP"}', '{"state":"AP","monthly":"5"}', '{"state":"AP","monthly":[-5,1,1,1,1,1,1,1,1,1,1,1]}', '{"state":"AP","monthly":["5",1,1,1,1,1,1,1,1,1,1,1]}',
    '{"state":"AP","monthly":[null,null,null,null,null,null,null,null,null,null,null,null]}', '{"state":"AP","monthly":[1,1,1,1,1,1,1,1,1,1,1,1],"maxDemand":-1}', '{"state":"AP","monthly":[1,1,1,1,1,1,1,1,1,1,1,1],"powerFactor":7}']) j,
  lateral pg_temp.try(format('insert into public.buyer_sites (company_id, name, record) values (%L, ''x'', ''{"v":1,"inp":%s}'')', pg_temp.id('co1'), j)) x;
select pg_temp.try(format('update public.buyer_sites set company_id = %L where id = %L', pg_temp.id('co2'), pg_temp.id('s1')));
select pg_temp.ok('S4 buyer can''t move a site to another company', company_id = pg_temp.id('co1')) from public.buyer_sites where id = pg_temp.id('s1');
select pg_temp.ok('S5 buyer can''t delete a site', x = 'rows=0', x) from pg_temp.try(format('delete from public.buyer_sites where id = %L', pg_temp.id('s1'))) x;

-- A save that names an old version changes nothing.
select pg_temp.ok('S5b a stale save changes nothing', x = 'rows=0', x) from pg_temp.try(format('update public.buyer_sites set name = ''old'' where id = %L and updated_at = ''2020-01-01''', pg_temp.id('s1'))) x;

-- Everyone else
select pg_temp.be(pg_temp.id('b2'));
select pg_temp.ok('S6 another buyer sees nothing', count(*) = 0, count(*)::text) from public.buyer_sites;
select pg_temp.ok('S7 another buyer can''t change it', x = 'rows=0', x) from pg_temp.try(format('update public.buyer_sites set name = ''x'' where id = %L', pg_temp.id('s1'))) x;
select pg_temp.ok('S8 another buyer can''t compare with it', x = 'not_found', x) from pg_temp.try(format('select public.similar_sites(%L)', pg_temp.id('s1'))) x;
select pg_temp.be(pg_temp.id('wait'));
select pg_temp.ok('S9 a buyer waiting for approval sees nothing', count(*) = 0, count(*)::text) from public.buyer_sites;
select pg_temp.be(pg_temp.id('dev'));
select pg_temp.ok('S10 a developer at the same company sees nothing', count(*) = 0, count(*)::text) from public.buyer_sites;
select pg_temp.ok('S11 a developer can''t add one', x like '%row-level security%', x) from pg_temp.try(format('insert into public.buyer_sites (company_id, name, record) values (%L, ''x'', pg_temp.rec(''textile''))', pg_temp.id('co1'))) x;
set local role anon;
select set_config('request.jwt.claims', '', true);
select pg_temp.ok('S12 a visitor is refused', x like 'permission denied%', x) from pg_temp.try('select 1 from public.buyer_sites') x;
set local role authenticated;

-- Staff check four other mills, which is one too few.
select pg_temp.be(current_setting('t.bd')::uuid);
insert into public.buyer_sites (id, company_id, name, record, measures, checked_at)
select pg_temp.id('p' || g), pg_temp.id('co' || g), 'Peer ' || g, pg_temp.rec('textile', case when g = 6 then 'TN' else 'AP' end),
  jsonb_build_object('perUnit', 6 + g, 'loadFactor', g / 10.0, 'solarShare', 0.3, 'profiled', g > 3), now() from generate_series(2, 5) g;
select pg_temp.ok('S13 staff see every site', count(*) = 5, count(*)::text) from public.buyer_sites where company_id in (select pg_temp.id('co' || g) from generate_series(1, 7) g);
select pg_temp.ok('S14 staff check is stamped with who', bool_and(checked_by = auth.uid())) from public.buyer_sites where id = pg_temp.id('p2');
select pg_temp.be(pg_temp.id('b1'));
select pg_temp.ok('S15 four companies give no middle values', x = '{"enough": false, "middle": {}}', x::text) from public.similar_sites(pg_temp.id('s1')) x;

-- A second site at one company, an unchecked site and another sector don't count.
select pg_temp.be(current_setting('t.bd')::uuid);
insert into public.buyer_sites (company_id, name, record, measures, checked_at) values
  (pg_temp.id('co2'), 'Older', pg_temp.rec('textile'), '{"loadFactor": 0.9}', now()),
  (pg_temp.id('co6'), 'Unchecked', pg_temp.rec('textile'), '{"loadFactor": 0.9}', null),
  (pg_temp.id('co7'), 'Hotel', pg_temp.rec('hotel'), '{"loadFactor": 0.9}', now());
select pg_temp.be(pg_temp.id('b1'));
select pg_temp.ok('S16 same company, unchecked and other sectors don''t count', x = '{"enough": false, "middle": {}}', x::text) from public.similar_sites(pg_temp.id('s1')) x;

-- The fifth company is in another state, so cost a unit stays hidden.
select pg_temp.be(current_setting('t.bd')::uuid);
delete from public.buyer_sites where name = 'Older' and company_id = pg_temp.id('co2');
insert into public.buyer_sites (company_id, name, record, measures, checked_at) values (pg_temp.id('co6'), 'Peer 6', pg_temp.rec('textile', 'TN'), '{"perUnit": 12, "loadFactor": 0.6}', now());
select pg_temp.be(pg_temp.id('b1'));
select pg_temp.ok('S17 five companies give a middle value, but not across states or without hourly data', x = '{"enough": true, "middle": {"loadFactor": 0.40}}', x::text) from public.similar_sites(pg_temp.id('s1')) x;

-- A test company's checked site doesn't count.
select pg_temp.be(current_setting('t.bd')::uuid);
update public.companies set is_test = true where id = pg_temp.id('co6');
select pg_temp.be(pg_temp.id('b1'));
select pg_temp.ok('S18 a test company doesn''t count', x = '{"enough": false, "middle": {}}', x::text) from public.similar_sites(pg_temp.id('s1')) x;

-- A buyer's change clears our check.
select pg_temp.be(current_setting('t.bd')::uuid);
update public.buyer_sites set checked_at = now() where id = pg_temp.id('s1');
select pg_temp.be(pg_temp.id('b1'));
select pg_temp.ok('S19 buyer sees the check', checked_at is not null) from public.buyer_sites where id = pg_temp.id('s1');
update public.buyer_sites set name = 'Mill one' where id = pg_temp.id('s1');
select pg_temp.ok('S20 a buyer''s change clears the check', checked_at is null and checked_by is null and name = 'Mill one') from public.buyer_sites where id = pg_temp.id('s1');
reset role;

do $t$ declare r text; begin
  select string_agg(test || ' => ' || outcome, E'\n' order by n) into r from t_results;
  raise exception E'TEST RESULTS (rolled back)\n%', r;
end $t$;
