-- Reverse auction test: run in Supabase > SQL Editor AFTER
-- supabase/migrations/20261230_reverse_auction.sql and
-- 20261231_auction_tape.sql and 20270101_auction_safeguards.sql.
--
-- It raises an error on purpose at the end so that everything it created,
-- and the switch it turned on, is rolled back. Every line in the message
-- should read PASS. Needs at least one approved BD account.

create temp table t_results (n serial, test text, outcome text);
grant all on t_results to public; grant usage on sequence t_results_n_seq to public;
create function pg_temp.ok(t text, good boolean, got text default '') returns void language sql as
  $f$ insert into t_results(test, outcome) values (t, case when good then 'PASS' else 'FAIL ' || coalesce(got, 'null') end) $f$;
create function pg_temp.id(k text) returns uuid language sql as $f$ select md5('auction-test-' || k)::uuid $f$;
create function pg_temp.be(who text, aal text default 'aal2', login text default null) returns void language sql as
  $f$ select set_config('request.jwt.claims', json_build_object('sub', case when who = 'bd' then current_setting('t.bd') else pg_temp.id(who)::text end, 'role', 'authenticated', 'aal', aal, 'session_id', coalesce(login, who || '-1'))::text, true) $f$;
create function pg_temp.try(q text) returns text language plpgsql as
  $f$ begin execute q; return 'ok'; exception when others then return sqlerrm; end $f$;
create function pg_temp.a() returns uuid language sql as $f$ select current_setting('t.a')::uuid $f$;
create function pg_temp.bid(p int, sure boolean default true) returns text language sql as $f$ select pg_temp.try(format('select public.auction_bid(%L, %s, %L)', pg_temp.a(), p, sure)) $f$;
create function pg_temp.view() returns jsonb language sql as $f$ select public.auction_view(pg_temp.a()) $f$;
-- Moves time by moving the auction instead.
create function pg_temp.shift(starts interval, ends interval) returns void language sql security definer as
  $f$ update auction.auctions set starts_at = clock_timestamp() + starts, ends_at = clock_timestamp() + ends where id = pg_temp.a();
      update auction.bidders set bid_at = bid_at - interval '10 seconds' where auction_id = pg_temp.a() $f$;
create function pg_temp.plan(who text[]) returns jsonb language sql as $f$ select jsonb_build_object('starts', now() + interval '10 days', 'apply_by', now() + interval '7 days', 'minutes', 30, 'extra', 5, 'cut', 1,
  'team', jsonb_build_array(current_setting('t.bd')), 'bidders', (select jsonb_agg(jsonb_build_object('company', pg_temp.id('c' || k), 'on_time', case k when 'd1' then 2 else 9 end, 'projects', 10, 'rating', 'A')) from unnest(who) k)) $f$;
create function pg_temp.app(k text) returns jsonb language sql as $f$ select jsonb_build_object('f', '{"type":"topcon","module":"M","count":"100","inverter":"I","inverters":"2","almm":"yes","land":"reg","pct":"100","grid":"app","who":"Person","job":"Director"}'::jsonb,
  'files', (select jsonb_object_agg(x, jsonb_build_object('name', x, 'path', pg_temp.a() || '/' || current_setting('t.' || k) || '/' || x || '-abcdefgh1.pdf')) from unnest(array['rep', 'land', 'lay', 'title', 'gridp', 'auth']) x)) $f$;

select set_config('t.bd', (select id::text from public.profiles where role = 'bd' and status = 'approved' limit 1), true);
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select pg_temp.id(k), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@auction-test.in',
  json_build_object('full_name', 'Person ' || k, 'company_name', 'Test Co', 'account_type', t)::jsonb, '{}', now(), now()
from (values ('b1', 'buyer'), ('b2', 'buyer'), ('d1', 'partner'), ('d2', 'partner'), ('d3', 'partner'), ('d4', 'partner'), ('d1b', 'partner'), ('wait', 'partner'), ('bd2', 'partner')) v(k, t);
insert into public.companies (id, name) select pg_temp.id('c' || k), 'Auction co ' || k from unnest(array['b1', 'b2', 'd1', 'd2', 'd3', 'd4']) k;
select set_config('l2g.status_change', 'on', true);
update public.profiles p set status = 'approved', company_id = pg_temp.id('c' || k) from unnest(array['b1', 'b2', 'd1', 'd2', 'd3', 'd4']) k where p.id = pg_temp.id(k);
update public.profiles set status = 'approved', role = 'bd' where id = pg_temp.id('bd2');
update public.profiles set status = 'approved', company_id = pg_temp.id('cd1') where id = pg_temp.id('d1b');
select set_config('l2g.status_change', '', true);
grant execute on all functions in schema pg_temp to public;

-- Switched off
set local role authenticated;
select pg_temp.be('bd');
select pg_temp.ok('A1 a real auction can''t be created while the switch is off', x = 'real_off', x) from pg_temp.try(format('select public.auction_create(%L)', pg_temp.id('cb1'))) x;
select pg_temp.ok('A2 nor can staff turn the switch on from the site', x like 'permission denied%', x) from pg_temp.try('update auction.settings set real_on = true') x;
select pg_temp.be('b1');
select pg_temp.ok('A3 a buyer with no auction sees none', public.auction_home() -> 'auctions' = '[]', public.auction_home()::text);
select pg_temp.be('wait');
select pg_temp.ok('A4 a waiting account is refused', x = 'not_approved', x) from pg_temp.try('select public.auction_home()') x;
reset role; set local role anon;
select pg_temp.ok('A5 a signed-out visitor is refused', x like 'permission denied%', x) from pg_temp.try('select public.auction_home()') x;
reset role; update auction.settings set real_on = true; set local role authenticated;
select pg_temp.be('bd');
select pg_temp.ok('A6 no real auction while the terms are a draft', x = 'terms_draft', x) from pg_temp.try(format('select public.auction_create(%L)', pg_temp.id('cb1'))) x;
reset role;
select pg_temp.ok('A7 the words of the terms can''t be edited', x like '%new version%', x) from pg_temp.try('update auction.terms set body = ''[]''') x;
update auction.terms set approved_at = now(); set local role authenticated;
create function pg_temp.agree() returns text language sql as $f$ select pg_temp.try(format('select public.auction_agree(%L, 1)', pg_temp.a())) $f$;

-- Setting up
select pg_temp.be('bd', 'aal1');
select pg_temp.ok('B1 a real auction needs two-step login', x = 'two_step', x) from pg_temp.try(format('select public.auction_create(%L)', pg_temp.id('cb1'))) x;
select pg_temp.be('d1');
select pg_temp.ok('B2 a developer can''t create one', x = 'not_yours', x) from pg_temp.try(format('select public.auction_create(%L)', pg_temp.id('cb1'))) x;
select pg_temp.be('bd');
select pg_temp.ok('B3 the buyer must be a company with a buyer login', x = 'no_buyer', x) from pg_temp.try(format('select public.auction_create(%L)', pg_temp.id('cd1'))) x;
select set_config('t.a', public.auction_create(pg_temp.id('cb1'))::text, true);
select pg_temp.ok('B3a staff accept the terms too', pg_temp.agree() = 'ok', pg_temp.agree());
select pg_temp.be('b2');
select pg_temp.ok('B3b a stranger can''t accept or look', pg_temp.agree() = 'not_yours' and pg_temp.try(format('select public.auction_gate(%L)', pg_temp.a())) = 'not_yours');
select pg_temp.ok('B4 another buyer can''t open it', x = 'not_yours', x) from pg_temp.try('select pg_temp.view()') x;
select pg_temp.be('b1');
select pg_temp.ok('B4a the buyer can''t send a request before accepting', x = 'terms', x) from pg_temp.try(format('select public.auction_request(%L, ''{}'')', pg_temp.a())) x;
select pg_temp.ok('B4b the buyer is shown the terms', public.auction_gate(pg_temp.a()) ->> 'ok' = 'false' and jsonb_array_length(public.auction_gate(pg_temp.a()) #> '{terms,body}') > 5);
select pg_temp.ok('B4c an old version can''t be accepted', x = 'moved_on', x) from pg_temp.try(format('select public.auction_agree(%L, 0)', pg_temp.a())) x;
select pg_temp.be('b1', 'aal1'); select pg_temp.ok('B4d nor with a password alone', pg_temp.agree() = 'two_step', pg_temp.agree()); select pg_temp.be('b1');
select pg_temp.ok('B4e the buyer accepts', pg_temp.agree() = 'ok' and public.auction_gate(pg_temp.a()) ->> 'ok' = 'true');
select pg_temp.ok('B5 a request with a silly limit is refused', x = 'bad_cap', x) from pg_temp.try(format('select public.auction_request(%L, ''{"units":"5","state":"AP","start":"Oct 2027","years":15,"cap":600000,"weights":{"price":50,"tech":20,"track":15,"ready":10,"fin":5}}'')', pg_temp.a())) x;
select pg_temp.ok('B6 so are weights that add up to nothing', x = 'bad_weights', x) from pg_temp.try(format('select public.auction_request(%L, ''{"units":"5","state":"AP","start":"Oct 2027","years":15,"cap":600,"weights":{"price":0,"tech":0,"track":0,"ready":0,"fin":0}}'')', pg_temp.a())) x;
select public.auction_request(pg_temp.a(), '{"units":"5","state":"AP","start":"Oct 2027","years":15,"cap":600,"weights":{"price":50,"tech":20,"track":15,"ready":10,"fin":5}}');
select pg_temp.ok('B7 the buyer can''t change it once sent', x = 'moved_on', x) from pg_temp.try(format('select public.auction_request(%L, ''{}'')', pg_temp.a())) x;
select pg_temp.ok('B8 the buyer can''t schedule it', x = 'not_yours', x) from pg_temp.try(format('select public.auction_schedule(%L, ''{}'')', pg_temp.a())) x;
select pg_temp.be('d1');
select pg_temp.ok('B9 a developer sees nothing before being invited', public.auction_home() -> 'auctions' = '[]');
select pg_temp.be('bd');
select pg_temp.ok('B10 two developers are too few', x = 'few_bidders', x) from pg_temp.try(format('select public.auction_schedule(%L, %L)', pg_temp.a(), pg_temp.plan(array['d1', 'd2']))) x;
select pg_temp.ok('B11 the buyer can''t also bid', x = 'bad_company', x) from pg_temp.try(format('select public.auction_schedule(%L, %L)', pg_temp.a(), pg_temp.plan(array['d1', 'd2', 'b1']))) x;
select pg_temp.ok('B12 the same developer twice is refused', x = 'bad_company', x) from pg_temp.try(format('select public.auction_schedule(%L, %L)', pg_temp.a(), pg_temp.plan(array['d1', 'd2', 'd2']))) x;
select pg_temp.ok('B13 an impossible delivery record is refused', x = 'bad_record', x) from pg_temp.try(format('select public.auction_schedule(%L, %L)', pg_temp.a(), jsonb_set(pg_temp.plan(array['d1', 'd2', 'd3']), '{bidders,0,on_time}', '11'))) x;
select public.auction_schedule(pg_temp.a(), pg_temp.plan(array['d1', 'd2', 'd3']));
select set_config('t.' || k, b ->> 'id', true) from unnest(array['d1', 'd2', 'd3']) k join jsonb_array_elements(pg_temp.view() -> 'bidders') b on b ->> 'name' = 'Auction co ' || k;

-- Applying
select pg_temp.be('d1');
select pg_temp.ok('C1 an invited developer sees it', jsonb_array_length(public.auction_home() -> 'auctions') = 1);
select pg_temp.ok('C2 without the buyer''s name', (pg_temp.view()::text || public.auction_home()::text) not like '%Auction co%', pg_temp.view()::text);
select pg_temp.ok('C2a and can''t apply before accepting the terms', x = 'terms', x) from pg_temp.try(format('select public.auction_apply(%L, %L)', pg_temp.a(), pg_temp.app('d1'))) x;
do $t$ declare k text; begin foreach k in array array['d2', 'd3', 'd1'] loop perform pg_temp.be(k); perform public.auction_agree(pg_temp.a(), 1); end loop; end $t$;
select pg_temp.ok('C3 and can''t bid before being verified', pg_temp.bid(500) = 'not_verified', pg_temp.bid(500));
select pg_temp.ok('C4 an application without files is refused', x = 'no_file_rep', x) from pg_temp.try(format('select public.auction_apply(%L, %L)', pg_temp.a(), pg_temp.app('d1'))) x;
select pg_temp.ok('C5 it can''t upload into another developer''s folder', x like '%row-level security%', x) from pg_temp.try(format('insert into storage.objects (bucket_id, name) values (''auction-files'', %L)', pg_temp.a() || '/' || current_setting('t.d2') || '/rep-abcdefgh1.pdf')) x;
select pg_temp.ok('C6 or a file type we don''t take', x like '%row-level security%', x) from pg_temp.try(format('insert into storage.objects (bucket_id, name) values (''auction-files'', %L)', pg_temp.a() || '/' || current_setting('t.d1') || '/rep-abcdefgh1.html')) x;
do $t$ declare k text; x text; begin
  foreach k in array array['d1', 'd2', 'd3'] loop
    perform pg_temp.be(k);
    foreach x in array array['rep', 'land', 'lay', 'title', 'gridp', 'auth'] loop
      insert into storage.objects (bucket_id, name) values ('auction-files', pg_temp.a() || '/' || current_setting('t.' || k) || '/' || x || '-abcdefgh1.pdf');
    end loop;
    if k = 'd2' then perform pg_temp.ok('C7 it can''t point at another developer''s files', pg_temp.try(format('select public.auction_apply(%L, %L)', pg_temp.a(), pg_temp.app('d1'))) = 'no_file_rep'); end if;
    perform public.auction_apply(pg_temp.a(), pg_temp.app(k));
  end loop;
end $t$;
select pg_temp.be('d1');
select pg_temp.ok('C8 it sees its own 6 files only', count(*) = 6, count(*)::text) from storage.objects where bucket_id = 'auction-files';
do $t$ declare n int := 0; m int := 0; begin
  begin delete from storage.objects where bucket_id = 'auction-files'; get diagnostics n = row_count; exception when others then null; end;
  begin update storage.objects set name = name || 'x' where bucket_id = 'auction-files'; get diagnostics m = row_count; exception when others then null; end;
  perform pg_temp.ok('C9 and can''t delete or swap them', n + m = 0, n || '/' || m);
end $t$;
select pg_temp.ok('C10 it can''t verify itself', x = 'not_yours', x) from pg_temp.try(format('select public.auction_review(%L, %L, ''{"ok":true,"tech":100,"land":"reg","grid":"yes"}'')', pg_temp.a(), current_setting('t.d1'))) x;
select pg_temp.be('b1');
select pg_temp.ok('C11 the buyer sees none of the files', count(*) = 0, count(*)::text) from storage.objects where bucket_id = 'auction-files';
select pg_temp.ok('C12 or who was invited', pg_temp.view()::text !~ 'co d\d', pg_temp.view()::text);
select pg_temp.be('bd2'); select pg_temp.agree();
select pg_temp.ok('C13 staff not named for it can''t verify', x = 'not_named', x) from pg_temp.try(format('select public.auction_review(%L, %L, ''{"ok":true,"tech":100,"land":"reg","grid":"yes"}'')', pg_temp.a(), current_setting('t.d1'))) x;
select pg_temp.be('bd');
select public.auction_review(pg_temp.a(), current_setting('t.d1')::uuid, '{"ok":false,"note":"Sign the letter"}');
select pg_temp.be('d1');
select pg_temp.ok('C14 a developer sent back sees why', pg_temp.view() #>> '{me,note}' = 'Sign the letter');
select public.auction_apply(pg_temp.a(), pg_temp.app('d1'));
select pg_temp.be('bd');
select public.auction_review(pg_temp.a(), current_setting('t.' || k)::uuid, jsonb_build_object('ok', true, 'tech', 80, 'land', 'reg', 'grid', 'yes')) from unnest(array['d1', 'd2', 'd3']) k;

-- Opening prices
select pg_temp.be('d1'); select pg_temp.ok('D1 over the limit is refused', pg_temp.bid(601) = 'over_limit', pg_temp.bid(601)); select pg_temp.ok('D2 opening price goes in', pg_temp.bid(540) = 'ok');
select pg_temp.be('d2'); select pg_temp.bid(550);
select pg_temp.be('bd');
select pg_temp.ok('D3 staff can''t see opening prices before the start', pg_temp.view()::text !~ '540|550' and (pg_temp.view() #>> '{bidders,0,priced}') is not null, pg_temp.view()::text);
select pg_temp.ok('D4 nor read them in the record', x = 'moved_on', x) from pg_temp.try(format('select public.auction_record(%L)', pg_temp.a())) x;
select pg_temp.ok('D7 nor get them from the chart', public.auction_tape(pg_temp.a()) = '[]', public.auction_tape(pg_temp.a())::text);
select pg_temp.shift('-1 second', '30 minutes');
select pg_temp.ok('D5 with two opening prices there is no live round', pg_temp.view() ->> 'phase' = 'short', pg_temp.view() ->> 'phase');
select pg_temp.be('d3'); select pg_temp.ok('D6 an opening price after the start is refused', pg_temp.bid(560) = 'closed', pg_temp.bid(560));
select pg_temp.shift('1 day', '2 days'); select pg_temp.bid(560);
select pg_temp.shift('-1 second', '30 minutes');

-- The bidding room
select pg_temp.shift('2 hours', '3 hours'); reset role;
create function pg_temp.knock() returns text language sql as $f$ select pg_temp.try(format('select public.auction_knock(%L)', pg_temp.a())) $f$;
create function pg_temp.room() returns jsonb language sql as $f$ select public.auction_room(pg_temp.a()) $f$;
create function pg_temp.letin(k text, ok boolean default true) returns jsonb language sql as $f$ select public.auction_admit(pg_temp.a(), (select (x ->> 'id')::uuid from jsonb_array_elements(pg_temp.room() -> 'people') x where x ->> 'email' = k || '@auction-test.in' and x ->> 'status' = 'waiting' limit 1), ok) $f$;
create function pg_temp.code(k text) returns text language sql security definer as $f$ select code from auction.door where person = pg_temp.id(k) and code is not null order by code_at desc limit 1 $f$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated; select pg_temp.be('d1');
select pg_temp.ok('R1 the room is shut two hours before', pg_temp.knock() = 'room_shut' and pg_temp.room() ->> 'open' = 'false', pg_temp.knock());
select pg_temp.shift('20 minutes', '50 minutes');
select pg_temp.knock(); select pg_temp.ok('R2 it opens, and a developer can ask to join', pg_temp.room() ->> 'status' = 'waiting', pg_temp.room()::text);
select pg_temp.ok('R3 it can''t let itself in', x = 'not_yours', x) from pg_temp.try(format('select public.auction_admit(%L, gen_random_uuid(), true)', pg_temp.a())) x;
select pg_temp.ok('R4 or guess before being let in', x = 'moved_on', x) from pg_temp.try(format('select public.auction_enter(%L, ''000000'', true)', pg_temp.a())) x;
select pg_temp.be('d1b'); select pg_temp.agree(); select pg_temp.ok('R5 a colleague who isn''t the bidder can''t join', pg_temp.knock() = 'not_bidder', pg_temp.knock());
select pg_temp.be('d2'); select pg_temp.knock(); select pg_temp.be('d3'); select pg_temp.knock();
select pg_temp.be('bd2'); select pg_temp.ok('R6 staff not named for it don''t see who is waiting', pg_temp.room() -> 'people' = '[]', pg_temp.room()::text);
select pg_temp.be('bd'); select pg_temp.ok('R7 the host sees all three', jsonb_array_length(pg_temp.room() -> 'people') = 3, pg_temp.room()::text);
select pg_temp.letin('d2', false); select pg_temp.letin('d1'); select pg_temp.letin('d3');
select pg_temp.ok('R8 but never a code', pg_temp.room()::text !~ '"code"');
select pg_temp.be('d2'); select pg_temp.ok('R9 someone refused is told, and must wait to ask again', pg_temp.room() ->> 'status' = 'refused' and pg_temp.knock() = 'slow_down');
select pg_temp.be('d1');
select pg_temp.ok('R10 the code isn''t on screen in a real auction', pg_temp.room() ->> 'status' = 'let_in' and pg_temp.room() ->> 'code' is null and pg_temp.code('d1') ~ '^\d{6}$', pg_temp.room()::text);
select pg_temp.ok('R11 the terms come before the code', x = 'terms', x) from pg_temp.try(format('select public.auction_enter(%L, %L, false)', pg_temp.a(), pg_temp.code('d1'))) x;
select pg_temp.ok('R12 a wrong code is counted', public.auction_enter(pg_temp.a(), 'x', true) ->> 'left' = '4' and public.auction_enter(pg_temp.a(), 'x', true) ->> 'left' = '3');
do $t$ begin for i in 1..3 loop perform public.auction_enter(pg_temp.a(), 'x', true); end loop; end $t$;
select pg_temp.ok('R13 after five the right one is dead too', public.auction_enter(pg_temp.a(), pg_temp.code('d1'), true) ->> 'wrong' = 'old');
select pg_temp.ok('R14 a new code can''t be asked for at once', x = 'slow_down', x) from pg_temp.try(format('select public.auction_new_code(%L)', pg_temp.a())) x;
reset role; update auction.door set code_at = code_at - interval '2 minutes'; set local role authenticated;
select public.auction_new_code(pg_temp.a());
select pg_temp.ok('R15 a new one works', public.auction_enter(pg_temp.a(), pg_temp.code('d1'), true) ->> 'status' = 'in');
select pg_temp.be('d1', 'aal2', 'd1-9'); select pg_temp.ok('R16 another login is still outside', pg_temp.room() ->> 'status' = 'outside');
reset role; update auction.door set asked_at = asked_at - interval '2 minutes'; set local role authenticated;
select pg_temp.be('d2'); select pg_temp.knock(); select pg_temp.be('bd'); select pg_temp.letin('d2');
select pg_temp.be('d2'); select public.auction_enter(pg_temp.a(), pg_temp.code('d2'), true);
select pg_temp.shift('-1 second', '30 minutes');
select pg_temp.be('d3'); select pg_temp.ok('R17 no live bid from outside the room', pg_temp.bid(559) = 'not_in_room', pg_temp.bid(559));
select public.auction_enter(pg_temp.a(), pg_temp.code('d3'), true);

-- Live
select pg_temp.be('d1');
select pg_temp.ok('E1 it is live', pg_temp.view() ->> 'phase' = 'live', pg_temp.view()::text);
select pg_temp.ok('E2 lowest price, but last, because of its delivery record', pg_temp.view() ->> 'price_place' = '1' and pg_temp.view() ->> 'place' = '3', pg_temp.view()::text);
select pg_temp.ok('E3 nothing about rivals reaches a developer', pg_temp.view()::text !~ '550|560|co d|on_time|rating|"score"|"list"', pg_temp.view()::text);
select pg_temp.ok('E4 the same or a higher price is refused', pg_temp.bid(541) = 'not_lower', pg_temp.bid(541));
select pg_temp.ok('E5 a price nobody confirmed is refused, big cut or small', pg_temp.bid(400, false) = 'sure' and pg_temp.bid(539, false) = 'sure' and pg_temp.view() #>> '{me,paise}' = '540', pg_temp.bid(539, false));
select pg_temp.ok('E6 1 paisa lower goes in', pg_temp.bid(539) = 'ok' and pg_temp.view() #>> '{me,paise}' = '539');
select pg_temp.ok('E7 sending it again changes nothing', pg_temp.bid(539) = 'ok');
select pg_temp.ok('E8 a second bid within a second is refused', pg_temp.bid(538) = 'slow_down', pg_temp.bid(538));
select pg_temp.be('d1b');
select pg_temp.ok('E8a a colleague can look', pg_temp.view() ->> 'seat' = 'dev' and public.auction_gate(pg_temp.a()) ->> 'mine' = 'false');
select pg_temp.ok('E8b but only the named person can bid', pg_temp.bid(530) = 'not_bidder', pg_temp.bid(530));
select pg_temp.ok('E8c or move the bidding to their screen', x = 'not_bidder', x) from pg_temp.try(format('select public.auction_here(%L)', pg_temp.a())) x;
select pg_temp.be('d1', 'aal2', 'd1-2');
select pg_temp.ok('E8d a second login is told about the first', public.auction_gate(pg_temp.a()) ->> 'elsewhere' = 'true' and pg_temp.bid(530) = 'other_screen', pg_temp.bid(530));
select public.auction_here(pg_temp.a());
select pg_temp.be('d1'); select pg_temp.ok('E8e taking over shuts out the first', pg_temp.bid(530) = 'other_screen', pg_temp.bid(530));
select public.auction_here(pg_temp.a()); select pg_temp.ok('E8f and it can be taken back', public.auction_gate(pg_temp.a()) ->> 'elsewhere' = 'false');
select pg_temp.ok('E9 a developer can''t bid for someone else', x = 'ok' and pg_temp.view() #>> '{me,paise}' = '539', x) from pg_temp.try(format('select public.auction_bid(%L, 539, false, %L)', pg_temp.a(), current_setting('t.d2'))) x;
select pg_temp.be('d4'); select pg_temp.ok('E10 one not invited can''t look or bid', pg_temp.bid(300) = 'not_yours' and pg_temp.try('select pg_temp.view()') = 'not_yours');
select pg_temp.be('d2', 'aal1'); select pg_temp.ok('E11 a password alone isn''t enough to bid', pg_temp.bid(549) = 'two_step', pg_temp.bid(549));
select pg_temp.be('b1'); select pg_temp.ok('E12 the buyer sees prices and numbers, not names', pg_temp.view()::text ~ '539' and pg_temp.view()::text !~ 'co d\d|on_time', pg_temp.view()::text);
select pg_temp.ok('E13 the buyer can''t bid or pause', pg_temp.bid(300) = 'not_yours' and pg_temp.try(format('select public.auction_control(%L, ''pause'')', pg_temp.a())) = 'not_yours');
select pg_temp.ok('E14 or choose early', x = 'moved_on', x) from pg_temp.try(format('select public.auction_choose(%L, %L)', pg_temp.a(), current_setting('t.d2'))) x;
select pg_temp.be('bd2');
select pg_temp.ok('E15 staff not named see no prices and can''t pause', pg_temp.view() ->> 'named' = 'false' and pg_temp.view()::text !~ '539|550' and pg_temp.try(format('select public.auction_control(%L, ''pause'')', pg_temp.a())) = 'not_named', pg_temp.view()::text);
select pg_temp.be('bd');
select pg_temp.ok('E16 named staff see it all', pg_temp.view()::text ~ '539' and pg_temp.view()::text ~ 'Auction co d1');
select public.auction_control(pg_temp.a(), 'pause');
select pg_temp.shift('-20 minutes', '10 minutes');
select pg_temp.be('d2'); select pg_temp.ok('E17 no bids while paused', pg_temp.bid(549) = 'paused', pg_temp.bid(549));
select pg_temp.be('bd'); select public.auction_control(pg_temp.a(), 'resume');
select pg_temp.ok('E18 staff can''t change records once it has started', x = 'moved_on', x) from pg_temp.try(format('select public.auction_schedule(%L, %L)', pg_temp.a(), pg_temp.plan(array['d1', 'd2', 'd3']))) x;

-- The chart
create function pg_temp.tape(x int, p_as text default null) returns text[] language sql as $f$ select array_agg(distinct t ->> x order by t ->> x) from jsonb_array_elements(public.auction_tape(pg_temp.a(), p_as)) t $f$;
select pg_temp.be('d1'); select pg_temp.ok('I1 a developer''s chart has only their own prices', pg_temp.tape(0) = '{me}' and pg_temp.tape(2) = '{539,540}', public.auction_tape(pg_temp.a())::text);
select pg_temp.ok('I2 even when asking as someone else', pg_temp.tape(2, current_setting('t.d2')) = '{539,540}' and pg_temp.tape(2, 'buyer') = '{539,540}', public.auction_tape(pg_temp.a(), 'buyer')::text);
select pg_temp.be('b1'); select pg_temp.ok('I3 the buyer''s has every price by number, no names', pg_temp.tape(2) = '{539,540,550,560}' and public.auction_tape(pg_temp.a())::text !~ 'co d' and not exists (select 1 from unnest(pg_temp.tape(0)) k where k !~ '^\d{1,2}$'), public.auction_tape(pg_temp.a())::text);
select pg_temp.be('bd2'); select pg_temp.ok('I4 staff not named get nothing', public.auction_tape(pg_temp.a()) = '[]');
select pg_temp.be('bd'); select pg_temp.ok('I5 named staff get every price', pg_temp.tape(2) = '{539,540,550,560}');
do $t$ declare k text; begin foreach k in array array['d4', 'b2'] loop perform pg_temp.be(k); perform pg_temp.ok('I6 another company is refused: ' || k, pg_temp.try('select public.auction_tape(pg_temp.a())') = 'not_yours'); end loop; end $t$;
reset role; set local role anon; select pg_temp.ok('I7 so is a signed-out visitor', pg_temp.try('select public.auction_tape(pg_temp.a())') like 'permission denied%'); reset role; set local role authenticated;

-- The end
select pg_temp.shift('-29 minutes', '1 minute');
select pg_temp.be('d2'); select pg_temp.bid(549);
select pg_temp.ok('F1 a late bid that keeps the same leader adds no time', (pg_temp.view() ->> 'left')::numeric < 61, pg_temp.view() ->> 'left');
select pg_temp.be('d3'); select pg_temp.bid(545);
select pg_temp.ok('F2 a new leader near the end puts the clock back to 5 minutes', (pg_temp.view() ->> 'left')::numeric between 295 and 300 and pg_temp.view() ->> 'place' = '1', pg_temp.view()::text);
select pg_temp.shift('-31 minutes', '-1 second');
select pg_temp.be('d1'); select pg_temp.ok('F3 one second late is late', pg_temp.bid(500) = 'closed', pg_temp.bid(500));
select pg_temp.be('b1');
select pg_temp.ok('F4 names appear for the buyer when it closes', pg_temp.view()::text ~ 'Auction co d1' and pg_temp.view() ->> 'phase' = 'closed');
select pg_temp.ok('F5 a choice that isn''t first needs a reason', x = 'need_reason', x) from pg_temp.try(format('select public.auction_choose(%L, %L)', pg_temp.a(), current_setting('t.d1'))) x;
select public.auction_choose(pg_temp.a(), current_setting('t.d3')::uuid);
select pg_temp.ok('F6 the choice is final', x = 'moved_on', x) from pg_temp.try(format('select public.auction_choose(%L, %L)', pg_temp.a(), current_setting('t.d2'))) x;
select pg_temp.be('d3'); select pg_temp.ok('F7 the winner is told', pg_temp.view() ->> 'result' = 'you');
select pg_temp.be('d1'); select pg_temp.ok('F8 the others learn only that it wasn''t them', pg_temp.view() ->> 'result' = 'other' and pg_temp.view()::text !~ '545|549|co d');

-- The record
select pg_temp.be('bd');
select pg_temp.ok('G1 the record is complete and intact', public.auction_record(pg_temp.a()) ->> 'intact' = 'true', public.auction_record(pg_temp.a())::text);
select pg_temp.ok('G1b every price in it was confirmed', count(*) >= 4 and bool_and(r #>> '{detail,confirmed}' = 'true'), count(*)::text) from jsonb_array_elements(public.auction_record(pg_temp.a()) -> 'rows') r where r ->> 'what' in ('opening', 'bid');
select pg_temp.ok('G1c and says who accepted which words', count(*) = 7 and count(distinct r #>> '{detail,words}') = 1, count(*)::text) from jsonb_array_elements(public.auction_record(pg_temp.a()) -> 'rows') r where r ->> 'what' = 'accepted_terms';
select pg_temp.ok('G1d nobody logged in can read the emails', x like 'permission denied%', x) from pg_temp.try('select public.mail_auction_take()') x;
reset role;
select set_config('t.mail', public.mail_auction_take()::text, true);
select pg_temp.ok('G1e emails during the auction never carry a price', count(*) = 3 and bool_and(m::text !~ 'paise'), current_setting('t.mail')) from jsonb_array_elements(current_setting('t.mail')::jsonb) m where m ->> 'kind' = 'bid';
select pg_temp.ok('G1f the statement lists every price of that bidder only', count(*) = 3 and bool_or(m ->> 'email' = 'd1@auction-test.in' and m::text ~ '540' and m::text ~ '539' and m::text !~ '550|560'), current_setting('t.mail')) from jsonb_array_elements(current_setting('t.mail')::jsonb) m where m ->> 'kind' = 'statement';
select pg_temp.ok('G1h a used or old code is never emailed', current_setting('t.mail') !~ '"kind": "code"', current_setting('t.mail'));
select pg_temp.ok('G1g nothing is sent twice', public.mail_auction_take() = '[]');
set local role authenticated; select pg_temp.be('bd');
select pg_temp.ok('G2 the refused look by unnamed staff is in it', public.auction_record(pg_temp.a())::text ~ '"refused"');
reset role;
select pg_temp.ok('G3 score by hand: 545 is 36.67 on price for half the marks, plus 16, 13.5, 10 and 4', round(score, 4) = round(18.333333 + 43.5, 4), score::text) from auction.ranking(pg_temp.a()) where bidder_id = current_setting('t.d3')::uuid;
select pg_temp.ok('G4 even the database owner can''t edit a log entry', x like '%can''t be changed', x) from pg_temp.try(format('update auction.log set paise = 1 where auction_id = %L', pg_temp.a())) x;
select pg_temp.ok('G5 or delete one', x like '%can''t be changed', x) from pg_temp.try(format('delete from auction.log where auction_id = %L', pg_temp.a())) x;
alter table auction.log disable trigger log_no_edits;
update auction.log set paise = 541 where auction_id = pg_temp.a() and paise = 539;
alter table auction.log enable trigger log_no_edits;
set local role authenticated; select pg_temp.be('bd');
select pg_temp.ok('G6 and if they switch that off, the record says which entry changed', x ->> 'intact' = 'false' and (select r ->> 'paise' from jsonb_array_elements(x -> 'rows') r where r ->> 'no' = x ->> 'bad_no') = '541') from public.auction_record(pg_temp.a()) x;
do $t$ declare t text; begin
  foreach t in array array['auctions', 'bidders', 'log', 'settings', 'terms', 'agreements', 'mail', 'door'] loop perform pg_temp.ok('G7 no direct access to ' || t, pg_temp.try('select * from auction.' || t) like 'permission denied%'); end loop;
end $t$;

-- Practice
select set_config('t.a', public.auction_practice()::text, true);
do $t$ begin for i in 1..4 loop perform public.auction_practice_skip(pg_temp.a()); end loop; end $t$;
select pg_temp.ok('H1 a practice auction reaches live with four bidders', pg_temp.view() ->> 'phase' = 'live' and jsonb_array_length(pg_temp.view() -> 'bidders') = 4, pg_temp.view()::text);
select pg_temp.ok('H2 staff can sit in the developer''s seat there', (select public.auction_view(pg_temp.a(), b ->> 'id') ->> 'seat' from jsonb_array_elements(pg_temp.view() -> 'bidders') b where b ->> 'me' = 'true') = 'dev');
do $t$ begin for i in 1..3 loop perform public.auction_practice_skip(pg_temp.a()); if pg_temp.view() ->> 'phase' = 'closed' then exit; end if; end loop; end $t$;
select pg_temp.ok('H3 and it closes', pg_temp.view() ->> 'phase' = 'closed', pg_temp.view() ->> 'phase');
do $t$ declare k text; begin
  foreach k in array array['b1', 'd1'] loop perform pg_temp.be(k); perform pg_temp.ok('H4 customers can''t see a practice auction: ' || k, pg_temp.try('select pg_temp.view()') = 'not_yours' and public.auction_home()::text not like '%' || pg_temp.a() || '%'); end loop;
  perform pg_temp.be('d1'); perform pg_temp.ok('H5 or start one', pg_temp.try('select public.auction_practice()') = 'not_yours');
end $t$;
reset role;

do $t$ declare r text; begin
  select string_agg(test || ' => ' || outcome, E'\n' order by n) into r from t_results;
  raise exception E'TEST RESULTS (rolled back)\n%', r;
end $t$;
