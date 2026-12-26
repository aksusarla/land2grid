-- Access-rules test: run in Supabase > SQL Editor AFTER the migration
-- (supabase/migrations/20261212_accounts_and_access.sql).
--
-- It creates a throwaway user, checks what visitors, pending users,
-- approved users, BD and admins can and can't do, and then raises an
-- error on purpose so the whole run is rolled back. Nothing is kept.
-- The results are in the error message: every line should read PASS
-- or the expected number.
--
-- Needs at least one approved admin and one approved BD account.

create temp table t_results (n serial, test text, outcome text);
grant all on t_results to public; grant usage on sequence t_results_n_seq to public;

-- ids
select set_config('t.admin', (select id::text from public.profiles where role='admin' order by created_at limit 1), true);
select set_config('t.bd', (select id::text from public.profiles where role='bd' limit 1), true);
select set_config('t.user', gen_random_uuid()::text, true);

-- T1: personal email sign-up refused by the database
do $t$ begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
  values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'someone@Gmail.com', '{}', '{}', now(), now());
  insert into t_results(test, outcome) values ('T1 gmail sign-up refused', 'FAIL: inserted');
exception when others then
  insert into t_results(test, outcome) values ('T1 gmail sign-up refused', 'PASS: ' || sqlerrm);
end $t$;
do $t$ begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
  values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x@mail.yahoo.co.in', '{}', '{}', now(), now());
  insert into t_results(test, outcome) values ('T1b yahoo subdomain refused', 'FAIL: inserted');
exception when others then
  insert into t_results(test, outcome) values ('T1b yahoo subdomain refused', 'PASS');
end $t$;

-- T2: corporate sign-up creates a pending profile with cleaned details
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (current_setting('t.user')::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'test.user@acme-power-test.in',
  '{"full_name":"  Test   User ","company_name":"Acme Power","phone":"+91 98765 43210"}', '{}', now(), now());
insert into t_results(test, outcome)
select 'T2 corporate sign-up -> pending profile', status || ' / ' || coalesce(full_name,'null') || ' / ' || coalesce(phone,'null') || ' / verified=' || email_verified
from public.profiles where id = current_setting('t.user')::uuid;

-- T3: anon cannot read projects, can read the summary and check emails
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $t$ begin
  perform 1 from public.projects limit 1;
  insert into t_results(test, outcome) values ('T3 anon reads projects', 'FAIL: allowed');
exception when others then
  insert into t_results(test, outcome) values ('T3 anon reads projects', 'PASS: ' || sqlerrm);
end $t$;
insert into t_results(test, outcome) select 'T3b anon summary', count(*)::text || ' states, ' || sum(projects) || ' projects' from public.public_pipeline_summary();
insert into t_results(test, outcome) select 'T3c anon check gmail', public.check_signup_email('a@gmail.com')::text;
insert into t_results(test, outcome) select 'T3d anon check corp', public.check_signup_email('a@tata.com')::text;
do $t$ begin
  perform public.is_admin();
  insert into t_results(test, outcome) values ('T3e anon calls is_admin', 'FAIL: allowed');
exception when others then
  insert into t_results(test, outcome) values ('T3e anon calls is_admin', 'PASS');
end $t$;
do $t$ begin
  perform 1 from public.profiles limit 1;
  insert into t_results(test, outcome) values ('T3f anon reads profiles', 'FAIL: allowed');
exception when others then
  insert into t_results(test, outcome) values ('T3f anon reads profiles', 'PASS');
end $t$;
reset role;

-- T4: pending user sees nothing confidential
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.user'), 'role', 'authenticated')::text, true);
insert into t_results(test, outcome) select 'T4 pending: projects visible', count(*)::text from public.projects;
insert into t_results(test, outcome) select 'T4b pending: state files visible', count(*)::text from storage.objects where bucket_id in ('partner-files','admin-files');
insert into t_results(test, outcome) select 'T4c pending: own profile visible', count(*)::text from public.profiles;
-- T5: user can't approve themselves
do $t$ begin
  update public.profiles set status = 'approved' where id = auth.uid();
  insert into t_results(test, outcome) select 'T5 self-approve via update', 'rows now ' || status from public.profiles where id = auth.uid();
exception when others then
  insert into t_results(test, outcome) values ('T5 self-approve via update', 'PASS: ' || sqlerrm);
end $t$;
do $t$ begin
  perform public.admin_set_account_status(auth.uid(), 'approved', null);
  insert into t_results(test, outcome) values ('T5b self-approve via rpc', 'FAIL');
exception when others then
  insert into t_results(test, outcome) values ('T5b self-approve via rpc', 'PASS: ' || sqlerrm);
end $t$;
do $t$ begin
  perform 1 from public.account_events;
  insert into t_results(test, outcome) select 'T5c user reads audit log', count(*)::text || ' rows' from public.account_events;
end $t$;
-- profile self-edit
select public.update_my_profile('Test User', '+919876543211', 'Acme Power Ltd');
insert into t_results(test, outcome) select 'T5d self edit', phone || ' / ' || company_name || ' / ' || status from public.profiles where id = auth.uid();
do $t$ begin
  perform public.update_my_profile('Test User', '+91123', 'Acme');
  insert into t_results(test, outcome) values ('T5e bad phone rejected', 'FAIL');
exception when others then
  insert into t_results(test, outcome) values ('T5e bad phone rejected', 'PASS: ' || sqlerrm);
end $t$;
reset role;

-- T6: BD cannot approve with a plain update, can with the function
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.bd'), 'role', 'authenticated')::text, true);
do $t$ begin
  update public.profiles set status = 'approved' where id = current_setting('t.user')::uuid;
  insert into t_results(test, outcome) values ('T6 bd plain-update approve', 'FAIL: allowed');
exception when others then
  insert into t_results(test, outcome) values ('T6 bd plain-update approve', 'PASS: ' || sqlerrm);
end $t$;
select public.admin_set_account_status(current_setting('t.user')::uuid, 'approved', 'Verified with Acme');
insert into t_results(test, outcome) select 'T6b bd approves via rpc', status from public.profiles where id = current_setting('t.user')::uuid;
do $t$ begin
  perform public.admin_set_account_status(current_setting('t.admin')::uuid, 'suspended', null);
  insert into t_results(test, outcome) values ('T6c bd suspends admin', 'FAIL: allowed');
exception when others then
  insert into t_results(test, outcome) values ('T6c bd suspends admin', 'PASS: ' || sqlerrm);
end $t$;
-- BD reads enquiries (20261225_bd_read_enquiries.sql) but can't delete them
do $t$ declare n int; begin
  insert into public.enquiries (name, email, company) values ('Access test', 'access-test@example.com', 'Access test');
  select count(*) into n from public.enquiries where email = 'access-test@example.com';
  insert into t_results(test, outcome) values ('T6d bd reads enquiries', case when n = 1 then 'PASS' else 'FAIL: sees ' || n end);
  delete from public.enquiries where email = 'access-test@example.com';
  get diagnostics n = row_count;
  insert into t_results(test, outcome) values ('T6e bd deletes enquiry', case when n = 0 then 'PASS: refused' else 'FAIL: deleted' end);
end $t$;
-- Land bank (20261226_land_bank.sql): BD can read it but not replace it
insert into t_results(test, outcome) select 'T6f bd reads land bank', count(*)::text || ' leads' from public.land_bank_leads;
do $t$ begin
  perform public.import_land_bank('{}'::jsonb, 'test');
  insert into t_results(test, outcome) values ('T6g bd replaces land bank', 'FAIL: allowed');
exception when others then
  insert into t_results(test, outcome) values ('T6g bd replaces land bank', case when sqlerrm = 'admin_only' then 'PASS: refused' else 'FAIL: ' || sqlerrm end);
end $t$;
-- Outreach (20261227_outreach.sql): BD can approve, but not start sending or mark as sent
insert into t_results(test, outcome) select 'T6h bd reads outreach', count(*)::text || ' emails' from public.outreach_emails;
do $t$ begin
  perform public.outreach_configure(false, null);
  insert into t_results(test, outcome) values ('T6i bd starts sending', 'FAIL: allowed');
exception when others then
  insert into t_results(test, outcome) values ('T6i bd starts sending', case when sqlerrm = 'admin_only' then 'PASS: refused' else 'FAIL: ' || sqlerrm end);
end $t$;
do $t$ begin
  perform public.outreach_claim(1, true);
  insert into t_results(test, outcome) values ('T6j bd takes emails to send', 'FAIL: allowed');
exception when others then
  insert into t_results(test, outcome) values ('T6j bd takes emails to send', 'PASS: refused');
end $t$;
reset role;

-- T7: approved user sees all projects and state files, but not other companies' documents
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.user'), 'role', 'authenticated')::text, true);
insert into t_results(test, outcome) select 'T7 approved: projects visible', count(*)::text from public.projects;
insert into t_results(test, outcome) select 'T7b approved: state files / admin files', (select count(*) from storage.objects where bucket_id='partner-files')::text || ' / ' || (select count(*) from storage.objects where bucket_id='admin-files')::text;
insert into t_results(test, outcome) select 'T7c approved, no company: progress rows', count(*)::text from public.project_progress;
insert into t_results(test, outcome) select 'T7f partner reads land bank', case when
  (select count(*) from public.land_bank_leads) + (select count(*) from public.land_bank_stations) +
  (select count(*) from public.land_bank_substations) + (select count(*) from public.land_bank_imports) = 0 then 'PASS: nothing' else 'FAIL: sees rows' end;
insert into t_results(test, outcome) select 'T7g partner reads outreach', case when
  (select count(*) from public.outreach_settings) + (select count(*) from public.outreach_emails) = 0 then 'PASS: nothing' else 'FAIL: sees rows' end;
insert into t_results(test, outcome) select 'T7d approved: profiles visible', count(*)::text from public.profiles;
do $t$ begin
  insert into public.projects(state, name, capacity) values ('X','Y',1);
  insert into t_results(test, outcome) values ('T7e user inserts project', 'FAIL: allowed');
exception when others then
  insert into t_results(test, outcome) values ('T7e user inserts project', 'PASS');
end $t$;
reset role;

-- T8: admin suspends; access cut immediately
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.admin'), 'role', 'authenticated')::text, true);
select public.admin_set_account_status(current_setting('t.user')::uuid, 'suspended', 'Test');
insert into t_results(test, outcome) select 'T8 admin reads audit log for user', string_agg(action || ':' || coalesce(detail->>'to',''), ', ' order by id) from public.account_events where user_id = current_setting('t.user')::uuid;
insert into t_results(test, outcome) select 'T8b admin still sees projects', count(*)::text from public.projects;
reset role;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.user'), 'role', 'authenticated')::text, true);
insert into t_results(test, outcome) select 'T8c suspended: projects visible', count(*)::text from public.projects;
reset role;

-- T9: email change to personal refused
do $t$ begin
  update auth.users set email_change = 'me@gmail.com' where id = current_setting('t.user')::uuid;
  insert into t_results(test, outcome) values ('T9 email change to gmail', 'FAIL: allowed');
exception when others then
  insert into t_results(test, outcome) values ('T9 email change to gmail', 'PASS');
end $t$;
-- T10: last login sync
update auth.users set last_sign_in_at = now(), email_confirmed_at = now() where id = current_setting('t.user')::uuid;
insert into t_results(test, outcome) select 'T10 login/verify sync', (last_login_at is not null)::text || ' / verified=' || email_verified from public.profiles where id = current_setting('t.user')::uuid;

do $t$ declare r text; begin
  select string_agg(test || ' => ' || outcome, E'\n' order by n) into r from t_results;
  raise exception E'TEST RESULTS (rolled back)\n%', r;
end $t$;
