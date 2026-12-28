-- ---------------------------------------------------------------
-- Reverse auction: terms, named bidders and confirmed prices (January 2027)
-- ---------------------------------------------------------------
-- Run once in Supabase > SQL Editor, after 20261231_auction_tape.sql and
-- after the matching page is live. Safe to re-run. If you ever re-run
-- 20261230_reverse_auction.sql, run this again after it.
--
-- What it adds:
--   1. Terms. Everyone accepts them before they can act in an auction. Each
--      auction keeps the version it began with. Who accepted, when, and a
--      fingerprint of the exact words go in the log.
--   2. A named bidder. The person who sends the application, with a signed
--      authority letter, is the only one who can send prices.
--   3. One screen. That person's prices count from one login at a time.
--   4. Confirmation. A new price that wasn't confirmed is refused, whatever
--      page or script sent it, and the log says it was confirmed.
--   5. The bidding room. It opens 30 minutes before the start. People ask to
--      join, land2grid lets them in, and a six-digit code goes to their inbox.
--      They accept the terms once more and enter it. No live bid counts from
--      a login that isn't in the room.
--   6. A list of emails to send. The auction-receipts function sends them.
--
-- THE TERMS BELOW ARE A DRAFT. A real auction can't be created until a lawyer
-- has checked them and someone runs, here:
--   update auction.terms set approved_at = now() where version = 1;
-- To change the words later, insert a new version. Never edit an old one.
-- ---------------------------------------------------------------

-- 1. Terms -------------------------------------------------------------
create table if not exists auction.terms (
  version integer primary key,
  body jsonb not null,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
insert into auction.terms (version, body) values (1, $terms$[
 {
  "h": "What this is",
  "p": [
   "This is a private auction for one buyer. Developers invited by land2grid lower their tariff for the buyer's requirement.",
   "land2grid checks applications, runs the auction and keeps the record. It doesn't buy, sell or supply power, and it isn't a party to the supply contract."
  ]
 },
 {
  "h": "Everyone",
  "p": [
   "You confirm that you are authorised to act for your company in this auction.",
   "Use only your own login, on a laptop or desktop computer. Don't share your password, your codes or your screen.",
   "Keep everything you see here confidential, before, during and after the auction.",
   "The server's clock decides the time of every action. Your own device's clock doesn't count."
  ]
 },
 {
  "h": "Developers: who may bid",
  "p": [
   "Only the person named in your company's signed authority letter can send prices, from one login at a time.",
   "Everything in your application must be true, and you must tell us if it changes.",
   "You set your price on your own. Don't discuss prices, or whether you will bid, with any other developer.",
   "Two companies with a common owner can't both bid in the same auction."
  ]
 },
 {
  "h": "Developers: your price",
  "p": [
   "Your price is for power delivered to the buyer's meter, with all charges in, fixed for the whole contract.",
   "You can change your opening price until the auction starts. After that you can only go lower.",
   "Every price you confirm is a firm offer. You can't withdraw it, and it stays open for 90 days after the auction closes.",
   "A price entered by mistake stands. It can be set aside only if the buyer and land2grid both agree in writing, and it stays in the record.",
   "If the buyer chooses you and you back out, the buyer can choose another offer and land2grid can refuse you in later auctions."
  ]
 },
 {
  "h": "Buyers",
  "p": [
   "Your requirement must be real, and the facts in it correct. It can't be changed once the auction is approved.",
   "You see bidder numbers during the auction and names after it closes.",
   "You can choose any offer or none. If you don't choose the best score, you give a reason, which is kept in the record.",
   "Don't share a developer's price or name with anyone outside your company, and don't negotiate prices with bidders while the auction is open."
  ]
 },
 {
  "h": "The land2grid team",
  "p": [
   "No project linked to land2grid can bid in this auction.",
   "Only the named people see prices, and only after the start. They don't pass them on to anyone.",
   "If land2grid earns a success fee, the buyer and every developer are told who pays it before the auction starts."
  ]
 },
 {
  "h": "If something goes wrong",
  "p": [
   "If the lead changes near the end, the clock goes back to the extra time shown for the auction.",
   "land2grid can pause, extend or cancel the auction to keep it fair. Time lost in a pause is given back.",
   "If you lose your connection, the auction carries on and your last price stands. No prices are taken by phone or email."
  ]
 },
 {
  "h": "Records and emails",
  "p": [
   "Every action is recorded with the person, the time and a fingerprint that shows any later change. Records are kept for ten years.",
   "The named bidder is emailed when a price goes in, and gets a full list of their prices after the close."
  ]
 },
 {
  "h": "After the auction",
  "p": [
   "The supply contract is agreed and signed separately, between the buyer and the chosen developer. Nothing is signed on this page.",
   "Our website terms and privacy policy also apply. These terms are governed by the laws of India, with the courts in Bengaluru."
  ]
 }
]$terms$) on conflict do nothing;

create or replace function auction.terms_fixed() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or new.body is distinct from old.body or new.version <> old.version then
    raise exception 'add a new version of the terms instead' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists terms_fixed on auction.terms;
create trigger terms_fixed before update or delete on auction.terms for each row execute function auction.terms_fixed();

create or replace function auction.newest_terms() returns integer language sql stable set search_path = '' as $$ select max(version) from auction.terms $$;
-- Auctions made before this have no terms, and nothing changes for them.
alter table auction.auctions add column if not exists terms integer references auction.terms(version);
alter table auction.auctions alter column terms set default auction.newest_terms();

create or replace function auction.need_terms() returns trigger language plpgsql set search_path = '' as $$
begin
  if not new.practice and not exists (select 1 from auction.terms where version = new.terms and approved_at is not null) then perform auction.fail('terms_draft'); end if;
  return new;
end $$;
drop trigger if exists need_terms on auction.auctions;
create trigger need_terms before insert on auction.auctions for each row execute function auction.need_terms();

create table if not exists auction.agreements (
  auction_id uuid not null references auction.auctions(id) on delete restrict,
  person uuid not null,
  seat text not null check (seat in ('team', 'buyer', 'dev')),
  version integer not null references auction.terms(version),
  at timestamptz not null,
  primary key (auction_id, person, seat)
);

create or replace function auction.agreed(a auction.auctions, s text) returns boolean language sql stable set search_path = '' as $$
  select a.terms is null or (a.practice and s = 'team') or exists (select 1 from auction.agreements g
    where g.auction_id = a.id and g.person = auth.uid() and g.version = a.terms and g.seat = case when s in ('team', 'buyer') then s else 'dev' end);
$$;

create or replace function auction.take(p_id uuid, p_as text, p_need text) returns auction.auctions
language plpgsql set search_path = '' as $$
declare a auction.auctions; s text;
begin
  select * into a from auction.auctions where id = p_id for update;
  s := case when a.id is not null then auction.seat(a, p_as) end;
  if s is null or (p_need = 'team' and s <> 'team') or (p_need = 'buyer' and s <> 'buyer') or (p_need = 'bidder' and s in ('team', 'buyer')) then
    perform auction.fail('not_yours');
  end if;
  if not a.practice then
    if not (select real_on from auction.settings) then perform auction.fail('real_off'); end if;
    if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then perform auction.fail('two_step'); end if;
  end if;
  -- Nobody acts before accepting this auction's terms. Staff playing the
  -- other seats in a practice auction are let through; the page still asks.
  if not auction.agreed(a, s) and not (a.practice and public.is_staff()) then perform auction.fail('terms'); end if;
  return a;
end $$;

-- 2. A named bidder, on one screen -------------------------------------
alter table auction.bidders add column if not exists person uuid references auth.users(id) on delete restrict;
alter table auction.bidders add column if not exists session text;

create or replace function auction.login() returns text language sql stable set search_path = '' as $$ select coalesce(auth.jwt() ->> 'session_id', 'none') $$;

-- What stands between this person and the auction: the terms, whether they
-- are the named bidder, and whether another login is in use. The first login
-- to arrive becomes the one that counts.
create or replace function public.auction_gate(p_id uuid, p_as text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions; s text; b auction.bidders; mine boolean; ok boolean;
begin
  select * into a from auction.auctions where id = p_id;
  s := case when a.id is not null then auction.seat(a, p_as) end;
  if s is null then perform auction.fail('not_yours'); end if;
  ok := auction.agreed(a, s);
  if s not in ('team', 'buyer') then
    select * into b from auction.bidders where id = s::uuid for update;
    mine := b.person = auth.uid() or b.person is null or (a.practice and public.is_staff());
    if mine and ok and b.session is null and b.status = 'verified' and (a.practice or auth.jwt() ->> 'aal' = 'aal2') then
      update auction.bidders set session = auction.login() where id = b.id returning * into b;
    end if;
  end if;
  return jsonb_build_object('ok', ok, 'terms', (select jsonb_build_object('version', t.version, 'body', t.body, 'draft', t.approved_at is null) from auction.terms t where t.version = a.terms),
    'company', (select c.name from public.companies c where c.id = public.my_company_id()),
    'mine', mine, 'bidder', (select coalesce(p.full_name, p.email) from public.profiles p where p.id = b.person),
    'elsewhere', coalesce(mine and b.session <> auction.login(), false));
end $$;

create or replace function public.auction_agree(p_id uuid, p_version integer, p_as text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions; s text; v auction.terms; t timestamptz := clock_timestamp(); k text;
begin
  select * into a from auction.auctions where id = p_id for update;
  s := case when a.id is not null then auction.seat(a, p_as) end;
  if s is null then perform auction.fail('not_yours'); end if;
  if not a.practice and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then perform auction.fail('two_step'); end if;
  if a.terms is distinct from p_version then perform auction.fail('moved_on'); end if;
  if not auction.agreed(a, s) then
    select * into v from auction.terms where version = a.terms;
    k := case when s in ('team', 'buyer') then s else 'dev' end;
    insert into auction.agreements values (p_id, auth.uid(), k, v.version, t);
    perform auction.write(p_id, 'accepted_terms', t, case when k = 'dev' then s::uuid end, null,
      jsonb_build_object('version', v.version, 'as', k, 'words', encode(sha256(convert_to(v.body::text, 'UTF8')), 'hex')));
  end if;
  return public.auction_gate(p_id, p_as);
end $$;

-- "Use this screen instead". The other login stops counting at once.
create or replace function public.auction_here(p_id uuid, p_as text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, p_as, 'bidder'); b auction.bidders;
begin
  select * into b from auction.bidders where id = auction.seat(a, p_as)::uuid;
  if b.person is distinct from auth.uid() and not (a.practice and public.is_staff()) then perform auction.fail('not_bidder'); end if;
  if b.session is distinct from auction.login() then
    update auction.bidders set session = auction.login() where id = b.id;
    perform auction.write(p_id, 'changed_screen', clock_timestamp(), b.id);
  end if;
  return public.auction_gate(p_id, p_as);
end $$;

-- As before, plus the authority letter and who it names.
create or replace function public.auction_apply(p_id uuid, p jsonb, p_as text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, p_as, 'bidder'); t timestamptz := clock_timestamp(); me auction.bidders; f jsonb := p -> 'f'; g jsonb := p -> 'files'; k text;
begin
  select * into me from auction.bidders where id = auction.seat(a, p_as)::uuid;
  if auction.phase(a, t) <> 'scheduled' or me.status not in ('invited', 'back') then perform auction.fail('moved_on'); end if;
  if t > a.apply_by and me.status = 'invited' then perform auction.fail('too_late'); end if;
  if length(p::text) > 60000 or jsonb_typeof(f) is distinct from 'object' or jsonb_typeof(g) is distinct from 'object' then perform auction.fail('bad_form'); end if;
  foreach k in array array['rep', 'land', 'lay', 'title', 'gridp', 'auth'] loop
    if coalesce(g -> k ->> 'path', '') not like a.id || '/' || me.id || '/' || k || '-%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'auction-files' and o.name = g -> k ->> 'path') then perform auction.fail('no_file_' || k); end if;
  end loop;
  if coalesce(f ->> 'type', '') not in ('topcon', 'hjt', 'perc', 'thin', 'poly') or coalesce(f ->> 'almm', '') not in ('yes', 'no')
     or coalesce(f ->> 'land', '') not in ('reg', 'lease', 'none') or coalesce(f ->> 'grid', '') not in ('yes', 'app', 'none')
     or char_length(coalesce(f ->> 'module', '')) not between 1 and 200 or char_length(coalesce(f ->> 'inverter', '')) not between 1 and 200
     or char_length(btrim(coalesce(f ->> 'who', ''))) not between 2 and 200 or char_length(btrim(coalesce(f ->> 'job', ''))) not between 2 and 200
     or char_length(coalesce(p ->> 'note', '')) > 500 then perform auction.fail('bad_form'); end if;
  perform auction.whole(f, 'count', 1, 999999999), auction.whole(f, 'inverters', 1, 999999999), auction.whole(f, 'pct', 0, 100);
  update auction.bidders set status = 'sent', note = null, person = auth.uid(), session = null,
    app = jsonb_build_object('f', f, 'files', g, 'note', p ->> 'note', 'rep', p -> 'rep', 'land', p -> 'land', 'lay', p -> 'lay') where id = me.id;
  perform auction.write(p_id, 'applied', t, me.id, null, jsonb_build_object('f', f, 'files', g));
end $$;

create or replace function public.auction_file_ok(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare x text[] := string_to_array(p_name, '/'); a auction.auctions; b auction.bidders; s text;
begin
  if cardinality(x) <> 3 or x[1] !~ '^[0-9a-f-]{36}$' or x[2] !~ '^[0-9a-f-]{36}$' then return false; end if;
  select * into b from auction.bidders where id::text = x[2] and auction_id::text = x[1];
  if b.id is null then return false; end if;
  select * into a from auction.auctions where id = b.auction_id;
  s := auction.seat(a, null);
  if s is null or s not in ('team', b.id::text) then return false; end if;
  if not p_write then return s <> 'team' or a.practice or auth.uid() = any (a.team); end if;
  return (s <> 'team' or a.practice) and b.status in ('invited', 'back') and auction.phase(a, clock_timestamp()) = 'scheduled'
    and x[3] ~ '^(rep|land|lay|title|gridp|auth)-[a-z0-9]{8,40}\.(pdf|kml|kmz|dwg|dxf|png|jpg|jpeg)$'
    and (select count(*) from storage.objects o where o.bucket_id = 'auction-files' and o.name like x[1] || '/' || x[2] || '/%') < 60;
end $$;

-- 3. Every price confirmed ---------------------------------------------
create or replace function auction.place(a auction.auctions, p_bidder uuid, p_paise integer, t timestamptz, p_live boolean)
returns void language plpgsql set search_path = '' as $$
declare l auction.log; was uuid; lead uuid; add_by interval;
begin
  if p_live then select r.bidder_id into was from auction.ranking(a.id) r where r.place = 1; end if;
  -- auction_bid() sets auction.confirmed. Practice rivals never do.
  l := auction.write(a.id, case when p_live then 'bid' else 'opening' end, t, p_bidder, p_paise,
    case when current_setting('auction.confirmed', true) = 'on' then '{"confirmed": true}'::jsonb else '{}'::jsonb end);
  update auction.bidders set bid = p_paise, bid_no = l.no, bid_at = t, receipt = l.hash,
    opening = case when p_live then opening else p_paise end where id = p_bidder;
  if not p_live then return; end if;
  select r.bidder_id into lead from auction.ranking(a.id) r where r.place = 1;
  -- A new first place near the end gives everyone time to answer, up to two
  -- hours in all.
  add_by := t + make_interval(mins => a.extra) - a.ends_at;
  if lead is distinct from was and add_by > interval '0' and a.auto_added + add_by <= interval '2 hours' then
    update auction.auctions set ends_at = ends_at + add_by, auto_added = auto_added + add_by where id = a.id;
    perform auction.write(a.id, 'extended', t, null, null, jsonb_build_object('minutes', a.extra));
  end if;
end $$;

create or replace function public.auction_bid(p_id uuid, p_paise integer, p_sure boolean default false, p_as text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, p_as, 'bidder'); me auction.bidders; t timestamptz; ph text;
begin
  -- The server's clock, read after the row is locked: nothing lands late.
  t := clock_timestamp(); ph := auction.phase(a, t);
  select * into me from auction.bidders where id = auction.seat(a, p_as)::uuid;
  if ph not in ('scheduled', 'live') then perform auction.fail('closed'); end if;
  if me.status <> 'verified' then perform auction.fail('not_verified'); end if;
  if me.person is distinct from auth.uid() and not (a.practice and public.is_staff()) then perform auction.fail('not_bidder'); end if;
  if me.session is null then update auction.bidders set session = auction.login() where id = me.id;
  elsif me.session <> auction.login() then perform auction.fail('other_screen'); end if;
  if ph = 'live' and not exists (select 1 from auction.door d where d.auction_id = p_id and d.person = auth.uid() and d.seat = me.id::text and d.login = auction.login() and d.status = 'in') then
    perform auction.fail('not_in_room');
  end if;
  if p_paise is null or p_paise < 1 or p_paise > a.cap then perform auction.fail('over_limit'); end if;
  -- The same price again is a repeat of a request whose answer got lost.
  if p_paise is distinct from me.bid then
    if ph = 'live' then
      if me.bid is null then perform auction.fail('no_opening'); end if;
      if a.paused_at is not null then perform auction.fail('paused'); end if;
      if p_paise > me.bid - a.cut then perform auction.fail('not_lower'); end if;
    end if;
    if not coalesce(p_sure, false) then perform auction.fail('sure'); end if;
    if ph = 'live' and t - me.bid_at < interval '1 second' then perform auction.fail('slow_down'); end if;
    perform set_config('auction.confirmed', 'on', true);
    perform auction.place(a, me.id, p_paise, t, ph = 'live');
    perform set_config('auction.confirmed', '', true);
  end if;
  return public.auction_view(p_id, p_as);
end $$;

-- 4. The bidding room ----------------------------------------------------
-- One row for each login that asks to join. A second login asks for itself,
-- so a stolen password can't walk in behind the real bidder.
create table if not exists auction.door (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references auction.auctions(id) on delete restrict,
  person uuid not null,
  seat text not null,
  login text not null,
  status text not null default 'waiting' check (status in ('waiting', 'let_in', 'in', 'refused')),
  asked_at timestamptz not null,
  code text,
  code_at timestamptz,
  tries integer not null default 0,
  unique (auction_id, person, seat, login)
);

-- Open from 30 minutes before the start until the auction closes.
create or replace function auction.room_open(a auction.auctions, t timestamptz) returns boolean language sql stable set search_path = '' as $$
  select case auction.phase(a, t) when 'live' then true when 'scheduled' then t >= a.starts_at - interval '30 minutes' else false end;
$$;

-- What someone sees at the door. Only a practice auction ever shows the code
-- on screen, so it can be tried without waiting for an email.
create or replace function public.auction_room(p_id uuid, p_as text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a auction.auctions; s text; d auction.door; t timestamptz := clock_timestamp(); mail text;
begin
  select * into a from auction.auctions where id = p_id;
  s := case when a.id is not null then auction.seat(a, p_as) end;
  if s is null then perform auction.fail('not_yours'); end if;
  if s = 'team' then
    if not a.practice and not auth.uid() = any (a.team) then return jsonb_build_object('open', auction.room_open(a, t), 'people', '[]'::jsonb); end if;
    return jsonb_build_object('open', auction.room_open(a, t), 'people', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'status', x.status, 'asked', x.asked_at,
        'name', coalesce(p.full_name, p.email), 'email', p.email, 'from', case when x.seat = 'buyer' then a.title else b.label end, 'buyer', x.seat = 'buyer') order by x.asked_at)
      from auction.door x join public.profiles p on p.id = x.person left join auction.bidders b on b.id::text = x.seat where x.auction_id = p_id and x.status <> 'refused'), '[]'));
  end if;
  select * into d from auction.door where auction_id = p_id and person = auth.uid() and seat = s and login = auction.login();
  select email into mail from public.profiles where id = auth.uid();
  return jsonb_build_object('open', auction.room_open(a, t), 'opens', a.starts_at - interval '30 minutes', 'status', coalesce(d.status, 'outside'),
    'email', regexp_replace(mail, '^(.).*(@.*)$', '\1***\2'), 'wait', case when d.status = 'let_in' then greatest(0, ceil(extract(epoch from d.code_at + interval '60 seconds' - t))) end,
    'code', case when a.practice and d.status = 'let_in' then d.code end);
end $$;

create or replace function public.auction_knock(p_id uuid, p_as text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, p_as, null); s text := auction.seat(a, p_as); t timestamptz := clock_timestamp(); b auction.bidders; d auction.door;
begin
  if s = 'team' then perform auction.fail('not_yours'); end if;
  if not auction.room_open(a, t) then perform auction.fail('room_shut'); end if;
  if s <> 'buyer' then
    select * into b from auction.bidders where id = s::uuid;
    if b.status <> 'verified' then perform auction.fail('not_verified'); end if;
    if b.person is distinct from auth.uid() and not (a.practice and public.is_staff()) then perform auction.fail('not_bidder'); end if;
  end if;
  select * into d from auction.door where auction_id = p_id and person = auth.uid() and seat = s and login = auction.login();
  -- Someone refused can ask again after a minute.
  if d.status = 'refused' and d.asked_at > t - interval '1 minute' then perform auction.fail('slow_down'); end if;
  if d.id is null or d.status = 'refused' then
    insert into auction.door (auction_id, person, seat, login, asked_at) values (p_id, auth.uid(), s, auction.login(), t)
      on conflict (auction_id, person, seat, login) do update set status = 'waiting', asked_at = t, code = null, tries = 0;
    perform auction.write(p_id, 'asked_to_join', t, b.id);
  end if;
  return public.auction_room(p_id, p_as);
end $$;

-- A new code, and its email. Six digits from the system's secure randomness.
create or replace function auction.send_code(d auction.door, t timestamptz) returns void language plpgsql set search_path = '' as $$
begin
  update auction.door set status = 'let_in', tries = 0, code_at = t,
    code = lpad(((('x' || substr(encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex'), 1, 12))::bit(48)::bigint) % 1000000)::text, 6, '0') where id = d.id;
  delete from auction.mail where door_id = d.id and sent_at is null;
  insert into auction.mail (auction_id, bidder_id, person, kind, door_id) values (d.auction_id, case when d.seat <> 'buyer' then d.seat::uuid end, d.person, 'code', d.id);
end $$;

create or replace function public.auction_admit(p_id uuid, p_door uuid, p_ok boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, null, 'team'); t timestamptz := clock_timestamp(); d auction.door;
begin
  if not a.practice and not auth.uid() = any (a.team) then perform auction.fail('not_named'); end if;
  if not auction.room_open(a, t) then perform auction.fail('room_shut'); end if;
  select * into d from auction.door where id = p_door and auction_id = p_id for update;
  if d.id is null then perform auction.fail('moved_on'); end if;
  if d.status = 'waiting' then
    if p_ok then perform auction.send_code(d, t); else update auction.door set status = 'refused', asked_at = t where id = d.id; end if;
    perform auction.write(p_id, case when p_ok then 'let_in' else 'refused_entry' end, t, case when d.seat <> 'buyer' then d.seat::uuid end, null, jsonb_build_object('person', d.person));
  end if;
  return public.auction_room(p_id, null);
end $$;

create or replace function public.auction_new_code(p_id uuid, p_as text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, p_as, null); t timestamptz := clock_timestamp(); d auction.door;
begin
  select * into d from auction.door where auction_id = p_id and person = auth.uid() and seat = auction.seat(a, p_as) and login = auction.login() for update;
  if d.status is distinct from 'let_in' or not auction.room_open(a, t) then perform auction.fail('moved_on'); end if;
  if d.code_at > t - interval '1 minute' then perform auction.fail('slow_down'); end if;
  perform auction.send_code(d, t);
  return public.auction_room(p_id, p_as);
end $$;

-- A wrong code is an answer and not an error, because an error would undo the count.
create or replace function public.auction_enter(p_id uuid, p_code text, p_agree boolean, p_as text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, p_as, null); s text := auction.seat(a, p_as); t timestamptz := clock_timestamp(); d auction.door;
begin
  if not coalesce(p_agree, false) then perform auction.fail('terms'); end if;
  if not auction.room_open(a, t) then perform auction.fail('room_shut'); end if;
  select * into d from auction.door where auction_id = p_id and person = auth.uid() and seat = s and login = auction.login() for update;
  if d.status = 'in' then return public.auction_room(p_id, p_as); end if;
  if d.status is distinct from 'let_in' then perform auction.fail('moved_on'); end if;
  if d.tries >= 5 or d.code_at < t - interval '10 minutes' then return public.auction_room(p_id, p_as) || '{"wrong":"old"}'; end if;
  if d.code is distinct from btrim(p_code) then
    update auction.door set tries = tries + 1 where id = d.id;
    return public.auction_room(p_id, p_as) || jsonb_build_object('wrong', case when d.tries >= 4 then 'old' else 'code' end, 'left', 4 - d.tries);
  end if;
  update auction.door set status = 'in', code = null where id = d.id;
  -- The login with the code becomes the one whose prices count.
  if s <> 'buyer' then update auction.bidders set session = auction.login() where id = s::uuid; end if;
  perform auction.write(p_id, 'entered', t, case when s <> 'buyer' then s::uuid end, null, jsonb_build_object('terms', a.terms, 'accepted_again', true));
  return public.auction_room(p_id, p_as);
end $$;

-- 5. Emails ------------------------------------------------------------
-- 'bid': a price went in. It never carries the price, because opening prices
-- are hidden even from us and our email provider keeps copies.
-- 'statement': every price that bidder sent, once the auction has closed.
-- 'code': the six digits that let someone into the bidding room.
create table if not exists auction.mail (
  id bigint generated always as identity primary key,
  auction_id uuid not null references auction.auctions(id) on delete restrict,
  bidder_id uuid references auction.bidders(id) on delete restrict,
  person uuid not null,
  kind text not null check (kind in ('bid', 'statement', 'code')),
  log_no integer,
  door_id uuid references auction.door(id) on delete cascade,
  taken_at timestamptz,
  sent_at timestamptz
);
create index if not exists mail_waiting_idx on auction.mail (bidder_id) where sent_at is null;

create or replace function auction.queue_mail() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select practice from auction.auctions where id = new.auction_id) then return null; end if;
  if new.kind in ('opening', 'bid') then
    insert into auction.mail (auction_id, bidder_id, person, kind, log_no) select new.auction_id, b.id, b.person, 'bid', new.no from auction.bidders b where b.id = new.bidder_id and b.person is not null;
  elsif new.kind = 'closed' then
    insert into auction.mail (auction_id, bidder_id, person, kind, log_no) select new.auction_id, b.id, b.person, 'statement', new.no from auction.bidders b
      where b.auction_id = new.auction_id and b.status = 'verified' and b.bid is not null and b.person is not null;
  end if;
  return null;
end $$;
drop trigger if exists queue_mail on auction.log;
create trigger queue_mail after insert on auction.log for each row execute function auction.queue_mail();

-- For the auction-receipts function only. Quick bids share one email, at most
-- one a minute for each bidder. The names don't start with auction_, because
-- the rule in 20261230_reverse_auction.sql opens those to everyone logged in.
create or replace function public.mail_auction_take() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t timestamptz := clock_timestamp(); r jsonb;
begin
  -- Codes that were used or ran out before their email went.
  delete from auction.mail m using auction.door d where d.id = m.door_id and m.sent_at is null and (d.status <> 'let_in' or d.code_at < t - interval '10 minutes');
  with due as (
    select m.id from auction.mail m where m.sent_at is null and (m.taken_at is null or m.taken_at < t - interval '5 minutes')
      and (m.kind <> 'bid' or not exists (select 1 from auction.mail x where x.bidder_id = m.bidder_id and x.kind = 'bid' and x.sent_at > t - interval '1 minute'))
    order by m.id limit 200 for update skip locked
  ), got as (
    update auction.mail m set taken_at = t from due where m.id = due.id returning m.*
  )
  select jsonb_agg(x) into r from (
    select jsonb_build_object('ids', jsonb_build_array(g.id), 'kind', 'code', 'email', p.email, 'name', p.full_name, 'auction', a.id, 'need', a.need, 'starts', a.starts_at, 'code', d.code, 'entries', '[]'::jsonb) x
    from got g join auction.auctions a on a.id = g.auction_id join public.profiles p on p.id = g.person join auction.door d on d.id = g.door_id
    where g.kind = 'code' and d.status = 'let_in' and d.code is not null and d.code_at > t - interval '10 minutes'
    union all
    select jsonb_build_object('ids', jsonb_agg(g.id), 'kind', g.kind, 'email', p.email, 'name', p.full_name, 'auction', a.id, 'need', a.need, 'starts', a.starts_at,
      'entries', case when g.kind = 'bid' then jsonb_agg(jsonb_build_object('at', l.at, 'what', l.kind, 'fingerprint', l.hash) order by l.no)
        else (select jsonb_agg(jsonb_build_object('at', e.at, 'what', e.kind, 'paise', e.paise, 'fingerprint', e.hash) order by e.no) from auction.log e where e.auction_id = a.id and e.bidder_id = g.bidder_id and e.kind in ('opening', 'bid')) end) x
    from got g join auction.auctions a on a.id = g.auction_id join public.profiles p on p.id = g.person join auction.log l on l.auction_id = g.auction_id and l.no = g.log_no
    group by g.kind, g.bidder_id, p.email, p.full_name, a.id) q;
  return coalesce(r, '[]');
end $$;

create or replace function public.mail_auction_done(p_ids bigint[]) returns void
language sql security definer set search_path = '' as $$ update auction.mail set sent_at = clock_timestamp() where id = any (p_ids) $$;

-- 6. Practice: the first press opens the bidding room, the next one starts.
create or replace function public.auction_practice_skip(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, null, 'team'); t timestamptz := clock_timestamp(); ph text := auction.phase(a, t); me auction.bidders;
begin
  if not a.practice then perform auction.fail('not_yours'); end if;
  if ph = 'request' then
    perform public.auction_request(p_id, '{"units":"5","state":"Andhra Pradesh","start":"October 2027","years":15,"cap":600,"weights":{"price":50,"tech":20,"track":15,"ready":10,"fin":5}}', 'buyer');
  elsif ph = 'submitted' then
    perform public.auction_schedule(p_id, jsonb_build_object('starts', t + interval '10 days', 'apply_by', t + interval '7 days', 'minutes', 30, 'extra', 5, 'cut', 1,
      'bidders', (select jsonb_agg(jsonb_build_object('id', id, 'on_time', on_time, 'projects', projects, 'rating', rating)) from auction.bidders where auction_id = p_id)));
  elsif ph = 'scheduled' and not auction.room_open(a, t) then
    select * into me from auction.bidders where auction_id = p_id and bot_floor is null and status <> 'removed';
    if me.id is not null then
      update auction.bidders set status = 'verified', tech = coalesce(tech, 80), app = case when app = '{}' then '{"f":{"type":"topcon"},"rep":{"kwp":3800}}' else app end where id = me.id;
      if me.bid is null then perform auction.place(a, me.id, ceil(a.cap * 0.893)::integer, t, false); end if;
    end if;
    update auction.auctions set starts_at = t + interval '10 minutes', ends_at = t + interval '10 minutes' + make_interval(mins => minutes), apply_by = least(apply_by, t), bot_at = t + interval '10 minutes 6 seconds' where id = p_id;
    perform auction.write(p_id, 'skipped', t);
  elsif ph in ('scheduled', 'short') then
    select * into me from auction.bidders where auction_id = p_id and bot_floor is null and status <> 'removed';
    if me.id is not null then
      update auction.bidders set status = 'verified', tech = coalesce(tech, 80), app = case when app = '{}' then '{"f":{"type":"topcon"},"rep":{"kwp":3800}}' else app end where id = me.id;
      if me.bid is null then perform auction.place(a, me.id, ceil(a.cap * 0.893)::integer, t, false); end if;
    end if;
    update auction.auctions set starts_at = clock_timestamp(), ends_at = clock_timestamp() + make_interval(mins => minutes), apply_by = least(apply_by, t), bot_at = t + interval '6 seconds' where id = p_id;
    if auction.phase((select x from auction.auctions x where x.id = p_id), clock_timestamp()) = 'short' then perform auction.fail('few_bidders'); end if;
    perform auction.write(p_id, 'skipped', t);
  elsif ph = 'live' then
    update auction.auctions set paused_at = null, auto_added = case when ends_at - coalesce(paused_at, t) <= interval '61 seconds' then auto_added else '0' end,
      ends_at = case when ends_at - coalesce(paused_at, t) <= interval '5 minutes 5 seconds' then t else t + interval '1 minute' end where id = p_id;
    perform auction.write(p_id, 'skipped', t);
  else perform auction.fail('moved_on'); end if;
end $$;

-- 7. Privileges --------------------------------------------------------
alter table auction.terms enable row level security;
alter table auction.agreements enable row level security;
alter table auction.mail enable row level security;
alter table auction.door enable row level security;
revoke all on all tables in schema auction from public, anon, authenticated;
revoke execute on all functions in schema auction from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'auction\_%' loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.mail_auction_take() from public, anon, authenticated;
revoke execute on function public.mail_auction_done(bigint[]) from public, anon, authenticated;
grant execute on function public.mail_auction_take() to service_role;
grant execute on function public.mail_auction_done(bigint[]) to service_role;
