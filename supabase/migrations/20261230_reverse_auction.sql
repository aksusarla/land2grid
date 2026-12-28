-- ---------------------------------------------------------------
-- Reverse auction (December 2026)
-- ---------------------------------------------------------------
-- Developers bid a tariff down for one buyer. Page: /auction/.
-- Guide: docs/REVERSE_AUCTION.md. Run once in Supabase > SQL Editor,
-- after 20261229_offers_and_available_sites.sql. Safe to re-run.
--
-- How it is protected:
--   - Every table is in the private schema `auction`. The browser can't
--     reach that schema, so no row can be read or changed directly.
--   - The only way in is the public.auction_* functions below. Each one
--     works out who is asking and returns only what that person may see.
--     A rival's name or price is never sent to a developer.
--   - Time, ranking and rules are decided here, on the server's clock,
--     with the auction row locked, so bids are handled one at a time.
--   - Everything that happens is added to auction.log, which can't be
--     edited. Each entry carries a fingerprint of the one before it.
--
-- REAL AUCTIONS ARE OFF. Only practice auctions, with made-up companies,
-- can run until auction.settings.real_on is set to true in the SQL
-- Editor. Do that only after the lawyer has answered the CERC question
-- in PRD 5.
-- ---------------------------------------------------------------

create schema if not exists auction;
revoke all on schema auction from public, anon, authenticated;

create table if not exists auction.settings (
  id boolean primary key default true check (id),
  real_on boolean not null default false
);
insert into auction.settings (id) values (true) on conflict do nothing;

create table if not exists auction.auctions (
  id uuid primary key default gen_random_uuid(),
  practice boolean not null,
  title text not null check (char_length(title) between 1 and 160),
  buyer_company uuid references public.companies(id) on delete restrict,
  phase text not null default 'request' check (phase in ('request', 'submitted', 'scheduled', 'closed', 'decided', 'cancelled')),
  -- What the buyer asks for. Prices are whole paise a unit everywhere.
  need jsonb not null default '{}'::jsonb,
  cap integer check (cap between 100 and 2000),
  weights jsonb not null default '{"price":50,"tech":20,"track":15,"ready":10,"fin":5}'::jsonb,
  note text,
  -- What land2grid sets.
  team uuid[] not null default '{}',
  apply_by timestamptz,
  starts_at timestamptz,
  ends_at timestamptz,
  minutes integer not null default 30 check (minutes between 5 and 240),
  extra integer not null default 5 check (extra between 0 and 30),
  cut integer not null default 1 check (cut between 1 and 50),
  paused_at timestamptz,
  auto_added interval not null default '0',
  -- How it ended.
  sealed_at timestamptz,
  chosen uuid,
  reason text,
  decided_at timestamptz,
  bot_at timestamptz,
  last_no integer not null default 0,
  last_hash text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (practice or buyer_company is not null)
);
create index if not exists auctions_buyer_idx on auction.auctions (buyer_company);

create table if not exists auction.bidders (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references auction.auctions(id) on delete restrict,
  company_id uuid references public.companies(id) on delete restrict,
  label text not null,
  seat integer not null,
  status text not null default 'invited' check (status in ('invited', 'sent', 'back', 'verified', 'removed')),
  app jsonb not null default '{}'::jsonb,
  note text,
  -- The delivery record. land2grid fills it in. A developer never sees it.
  on_time integer not null default 0 check (on_time >= 0),
  projects integer not null default 0 check (projects >= on_time),
  land text not null default 'none' check (land in ('reg', 'lease', 'none')),
  grid text not null default 'none' check (grid in ('yes', 'app', 'none')),
  rating text not null default 'None' check (rating in ('AA', 'A', 'BBB', 'BB', 'None')),
  tech integer check (tech between 0 and 100),
  opening integer,
  bid integer check (bid > 0),
  bid_no integer,
  bid_at timestamptz,
  receipt text,
  bot_floor integer,
  unique (auction_id, seat),
  unique (auction_id, company_id)
);
create index if not exists bidders_company_idx on auction.bidders (company_id);

create table if not exists auction.log (
  auction_id uuid not null references auction.auctions(id) on delete restrict,
  no integer not null,
  at timestamptz not null,
  actor uuid,
  kind text not null,
  bidder_id uuid,
  paise integer,
  detail jsonb not null default '{}'::jsonb,
  hash text not null,
  primary key (auction_id, no)
);

alter table auction.settings enable row level security;
alter table auction.auctions enable row level security;
alter table auction.bidders enable row level security;
alter table auction.log enable row level security;
revoke all on all tables in schema auction from public, anon, authenticated;

create or replace function auction.no_edits() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'the auction log can''t be changed' using errcode = '42501';
end $$;
drop trigger if exists log_no_edits on auction.log;
create trigger log_no_edits before update or delete on auction.log for each row execute function auction.no_edits();
drop trigger if exists log_no_truncate on auction.log;
create trigger log_no_truncate before truncate on auction.log for each statement execute function auction.no_edits();

-- 1. The log -----------------------------------------------------------
create or replace function auction.fingerprint(prev text, l auction.log) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(concat_ws('|', prev, l.auction_id, l.no,
    to_char(l.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), coalesce(l.actor::text, ''), l.kind,
    coalesce(l.bidder_id::text, ''), coalesce(l.paise::text, ''), l.detail::text), 'UTF8')), 'hex');
$$;

-- Adds one entry and returns its fingerprint. The caller holds the lock on
-- the auction row, so numbers have no gaps and the order is certain.
create or replace function auction.write(p_auction uuid, p_kind text, p_at timestamptz, p_bidder uuid default null, p_paise integer default null, p_detail jsonb default '{}')
returns auction.log language plpgsql set search_path = '' as $$
declare l auction.log; prev text;
begin
  select last_no + 1, last_hash into l.no, prev from auction.auctions where id = p_auction for update;
  l.auction_id := p_auction; l.at := p_at; l.actor := auth.uid(); l.kind := p_kind;
  l.bidder_id := p_bidder; l.paise := p_paise; l.detail := coalesce(p_detail, '{}');
  l.hash := auction.fingerprint(prev, l);
  insert into auction.log select l.*;
  update auction.auctions set last_no = l.no, last_hash = l.hash where id = p_auction;
  return l;
end $$;

-- 2. Who is asking, and where the auction has got to -------------------
create or replace function auction.fail(code text) returns void language plpgsql set search_path = '' as $$
begin raise exception '%', code using errcode = 'P0001'; end $$;

-- 'team', 'buyer' or a bidder's id, or null for no access. Staff can take
-- the buyer's or a developer's place in a practice auction only.
create or replace function auction.seat(a auction.auctions, p_as text) returns text
language plpgsql stable set search_path = '' as $$
declare co uuid := public.my_company_id(); r text;
begin
  select role into r from public.profiles where id = auth.uid() and status = 'approved';
  if r in ('admin', 'bd') then
    if p_as is null then return 'team'; end if;
    if not a.practice then return null; end if;
    if p_as = 'buyer' then return 'buyer'; end if;
    return (select id::text from auction.bidders where auction_id = a.id and id::text = p_as and status <> 'removed');
  end if;
  if co is null then return null; end if;
  if r = 'buyer' then return case when a.buyer_company = co then 'buyer' end; end if;
  if r = 'partner' and a.phase in ('scheduled', 'closed', 'decided', 'cancelled') then
    return (select id::text from auction.bidders where auction_id = a.id and company_id = co and status <> 'removed');
  end if;
  return null;
end $$;

-- The clock decides when a scheduled auction is live or closed, so nothing
-- has to run at the right moment. 'short' means fewer than three developers
-- sent an opening price, so there is no live round.
create or replace function auction.phase(a auction.auctions, t timestamptz) returns text
language sql stable set search_path = '' as $$
  select case
    when a.phase <> 'scheduled' then a.phase
    when t < a.starts_at then 'scheduled'
    when (select count(*) from auction.bidders b where b.auction_id = a.id and b.status = 'verified' and b.bid is not null) < 3 then 'short'
    when a.paused_at is not null or t < a.ends_at then 'live'
    else 'closed' end;
$$;

-- Locks the auction and checks the caller may change it. Every change
-- starts here.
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
  return a;
end $$;

create or replace function auction.whole(p jsonb, k text, lo numeric, hi numeric) returns integer
language plpgsql immutable set search_path = '' as $$
declare v text := p ->> k;
begin
  if v is null or v !~ '^\d{1,9}$' or v::numeric not between lo and hi then perform auction.fail('bad_' || k); end if;
  return v::integer;
end $$;

-- 3. Score and ranking -------------------------------------------------
-- 100 points in all. Price earns 4 points for each 1% below the buyer's
-- limit. A rival's bid never changes anyone else's score. Ties go to the
-- earlier bid.
create or replace function auction.ranking(p_auction uuid)
returns table (bidder_id uuid, place bigint, price_place bigint, bidders bigint, price_points numeric, other_points numeric, score numeric)
language sql stable set search_path = '' as $$
  with w as (
    select a.cap, (a.weights ->> 'price')::numeric p, (a.weights ->> 'tech')::numeric te, (a.weights ->> 'track')::numeric tr,
      (a.weights ->> 'ready')::numeric re, (a.weights ->> 'fin')::numeric fi
    from auction.auctions a where a.id = p_auction
  ), s as (
    select b.id, b.bid, b.bid_no,
      round(least(100, greatest(0, (w.cap - b.bid) * 400.0 / w.cap)) * w.p / (w.p + w.te + w.tr + w.re + w.fi), 6) pp,
      round((coalesce(b.tech, 0) * w.te
        + case when b.projects > 0 then b.on_time * 100.0 / b.projects else 0 end * w.tr
        + (case b.land when 'reg' then 50 when 'lease' then 30 else 0 end + case b.grid when 'yes' then 50 when 'app' then 20 else 0 end) * w.re
        + case b.rating when 'AA' then 100 when 'A' then 80 when 'BBB' then 60 when 'BB' then 30 else 0 end * w.fi)
        / (w.p + w.te + w.tr + w.re + w.fi), 6) op
    from auction.bidders b, w where b.auction_id = p_auction and b.status = 'verified' and b.bid is not null
  )
  select id, row_number() over (order by pp + op desc, bid_no), row_number() over (order by bid, bid_no), count(*) over (), pp, op, pp + op from s;
$$;

-- Records a bid that has already been checked. Shared by developers and by
-- the made-up rivals in a practice auction.
create or replace function auction.place(a auction.auctions, p_bidder uuid, p_paise integer, t timestamptz, p_live boolean)
returns void language plpgsql set search_path = '' as $$
declare l auction.log; was uuid; lead uuid; add_by interval;
begin
  if p_live then select r.bidder_id into was from auction.ranking(a.id) r where r.place = 1; end if;
  l := auction.write(a.id, case when p_live then 'bid' else 'opening' end, t, p_bidder, p_paise);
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

-- Once the clock runs out, writes the final ranking to the log, once.
create or replace function auction.seal(p_id uuid) returns void language plpgsql set search_path = '' as $$
declare a auction.auctions; t timestamptz;
begin
  select * into a from auction.auctions where id = p_id for update;
  t := clock_timestamp();
  if a.sealed_at is not null or auction.phase(a, t) <> 'closed' then return; end if;
  update auction.auctions set sealed_at = t, phase = 'closed' where id = p_id;
  perform auction.write(p_id, 'closed', t, null, null, (select jsonb_build_object('cap', a.cap, 'weights', a.weights, 'ends_at', a.ends_at, 'result',
    jsonb_agg(jsonb_build_object('place', r.place, 'bidder', b.id, 'name', b.label, 'paise', b.bid, 'score', r.score, 'tech', b.tech, 'on_time', b.on_time,
      'projects', b.projects, 'land', b.land, 'grid', b.grid, 'rating', b.rating) order by r.place))
    from auction.ranking(p_id) r join auction.bidders b on b.id = r.bidder_id));
end $$;

-- 4. Reading -----------------------------------------------------------
create or replace function public.auction_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t timestamptz := clock_timestamp(); r text;
begin
  select role into r from public.profiles where id = auth.uid() and status = 'approved';
  if r is null then perform auction.fail('not_approved'); end if;
  return jsonb_build_object('role', case when r in ('admin', 'bd') then 'team' when r = 'buyer' then 'buyer' when r = 'partner' then 'dev' else 'none' end,
    'real_on', (select real_on from auction.settings),
    'auctions', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'practice', a.practice, 'phase', auction.phase(a, t), 'starts', a.starts_at,
        'title', case when s in ('team', 'buyer') then a.title end, 'units', a.need -> 'units', 'state', a.need -> 'state') order by a.created_at desc)
      from auction.auctions a cross join lateral (select auction.seat(a, null) as s) q where s is not null and a.phase <> 'cancelled'), '[]'));
end $$;

create or replace function public.auction_view(p_id uuid, p_as text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions; s text; t timestamptz := clock_timestamp(); ph text; o jsonb; me auction.bidders; open_book boolean; named boolean; rnk record;
begin
  select * into a from auction.auctions where id = p_id;
  s := case when a.id is not null then auction.seat(a, p_as) end;
  if s is null then perform auction.fail('not_yours'); end if;
  ph := auction.phase(a, t);
  if ph = 'live' and a.practice and a.paused_at is null and a.bot_at <= t then perform auction.rival(p_id); select * into a from auction.auctions where id = p_id; end if;
  if ph = 'closed' and a.sealed_at is null then perform auction.seal(p_id); select * into a from auction.auctions where id = p_id; end if;
  t := clock_timestamp(); ph := auction.phase(a, t);

  o := jsonb_build_object('id', a.id, 'now', t, 'practice', a.practice, 'phase', ph, 'need', a.need, 'cap', a.cap, 'weights', a.weights,
    'apply_by', a.apply_by, 'starts', a.starts_at, 'ends', a.ends_at, 'minutes', a.minutes, 'extra', a.extra, 'cut', a.cut, 'paused', a.paused_at is not null,
    'left', case when ph = 'live' then greatest(0, extract(epoch from a.ends_at - coalesce(a.paused_at, t))) end, 'extended', a.auto_added > interval '0');

  if s = 'buyer' then
    o := o || jsonb_build_object('seat', 'buyer', 'title', a.title, 'note', a.note,
      'invited', (select count(*) from auction.bidders where auction_id = a.id and status <> 'removed'));
    -- Bidder numbers while it runs. Names and records once it has closed.
    if ph = 'live' then
      o := o || jsonb_build_object('list', (select jsonb_agg(jsonb_build_object('n', b.seat, 'paise', b.bid, 'low', r.price_place = 1,
        'pp', round(r.price_points, 1), 'op', round(r.other_points, 1), 'score', round(r.score, 1)) order by r.place)
        from auction.ranking(a.id) r join auction.bidders b on b.id = r.bidder_id));
    elsif ph in ('closed', 'decided') then
      o := o || jsonb_build_object('chosen', a.chosen, 'reason', a.reason, 'list', (select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.label, 'paise', b.bid,
        'low', r.price_place = 1, 'pp', round(r.price_points, 1), 'op', round(r.other_points, 1), 'score', round(r.score, 1), 'tech', b.tech, 'on_time', b.on_time,
        'projects', b.projects, 'land', b.land, 'grid', b.grid, 'rating', b.rating, 'type', b.app #> '{f,type}', 'kwp', b.app #> '{rep,kwp}') order by r.place)
        from auction.ranking(a.id) r join auction.bidders b on b.id = r.bidder_id));
    end if;
    return o;
  end if;

  if s <> 'team' then
    -- A developer: their own application, price and place, and how many are
    -- bidding. Nothing about anyone else, and not their delivery record.
    select * into me from auction.bidders where id = s::uuid;
    o := o || jsonb_build_object('seat', 'dev', 'me', jsonb_build_object('id', me.id, 'status', me.status, 'app', me.app, 'note', me.note, 'paise', me.bid,
      'at', me.bid_at, 'receipt', me.receipt));
    if ph in ('live', 'closed', 'decided') and me.bid is not null then
      select * into rnk from auction.ranking(a.id) r where r.bidder_id = me.id;
      o := o || jsonb_build_object('place', rnk.place, 'price_place', rnk.price_place, 'field', rnk.bidders);
    end if;
    if ph = 'decided' then o := o || jsonb_build_object('result', case when a.chosen = me.id then 'you' when a.chosen is null then 'none' else 'other' end); end if;
    return o;
  end if;

  -- land2grid. Only the named people see prices in a real auction, and
  -- their first look is logged. Nobody sees opening prices before the start.
  named := a.practice or a.phase in ('request', 'submitted') or auth.uid() = any (a.team);
  open_book := named and ph in ('live', 'closed', 'decided');
  if ph in ('live', 'closed', 'decided') and not a.practice
     and not exists (select 1 from auction.log l where l.auction_id = a.id and l.actor = auth.uid() and l.kind = case when named then 'watched' else 'refused' end) then
    perform auction.write(a.id, case when named then 'watched' else 'refused' end, t);
  end if;
  return o || jsonb_build_object('seat', 'team', 'title', a.title, 'note', a.note, 'named', named, 'team', a.team, 'buyer_company', a.buyer_company,
    'chosen', case when open_book then a.chosen end, 'reason', a.reason,
    'bidders', (select jsonb_agg(jsonb_build_object('id', b.id, 'company', b.company_id, 'name', b.label, 'seat', b.seat, 'status', b.status, 'on_time', b.on_time,
        'projects', b.projects, 'land', b.land, 'grid', b.grid, 'rating', b.rating, 'tech', b.tech, 'note', b.note, 'priced', b.bid is not null, 'me', b.bot_floor is null)
        || case when named then jsonb_build_object('app', b.app) else '{}' end
        || case when open_book and r.place is not null then jsonb_build_object('paise', b.bid, 'opening', b.opening, 'bid_at', case when b.bid is distinct from b.opening then b.bid_at end,
          'place', r.place, 'price_place', r.price_place, 'pp', round(r.price_points, 1), 'op', round(r.other_points, 1), 'score', round(r.score, 1)) else '{}' end
        order by case when open_book then r.place end nulls last, b.label)
      from auction.bidders b left join auction.ranking(a.id) r on r.bidder_id = b.id where b.auction_id = a.id and b.status <> 'removed'),
    'log', case when open_book then (select jsonb_agg(jsonb_build_object('at', x.at, 'kind', x.kind, 'paise', x.paise, 'name', x.label, 'detail', x.detail) order by x.no desc)
      from (select l.*, b.label from auction.log l left join auction.bidders b on b.id = l.bidder_id
        where l.auction_id = a.id and l.kind in ('bid', 'extended', 'paused', 'resumed', 'added') order by l.no desc limit 8) x) end);
end $$;

-- The lists land2grid needs to set one up.
create or replace function public.auction_options() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then perform auction.fail('not_yours'); end if;
  return jsonb_build_object(
    'staff', (select jsonb_agg(jsonb_build_object('id', id, 'name', coalesce(full_name, email)) order by coalesce(full_name, email)) from public.profiles where role in ('admin', 'bd') and status = 'approved'),
    'companies', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'buyers', n.b, 'partners', n.p, 'last', r.rec) order by c.name)
      from public.companies c
      cross join lateral (select count(*) filter (where role = 'buyer') b, count(*) filter (where role = 'partner') p from public.profiles where company_id = c.id and status = 'approved') n
      left join lateral (select jsonb_build_object('on_time', b.on_time, 'projects', b.projects, 'rating', b.rating) rec from auction.bidders b
        join auction.auctions a on a.id = b.auction_id where b.company_id = c.id and not a.practice order by a.created_at desc limit 1) r on true
      where not c.is_test));
end $$;

-- 5. Setting one up ----------------------------------------------------
create or replace function public.auction_create(p_company uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; n text;
begin
  if not public.is_staff() then perform auction.fail('not_yours'); end if;
  if not (select real_on from auction.settings) then perform auction.fail('real_off'); end if;
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then perform auction.fail('two_step'); end if;
  select c.name into n from public.companies c where c.id = p_company
    and exists (select 1 from public.profiles p where p.company_id = c.id and p.role = 'buyer' and p.status = 'approved');
  if n is null then perform auction.fail('no_buyer'); end if;
  insert into auction.auctions (practice, title, buyer_company, team, created_by) values (false, n, p_company, array[auth.uid()], auth.uid()) returning id into v;
  perform auction.write(v, 'created', clock_timestamp());
  return v;
end $$;

-- A practice auction: made-up buyer, three made-up rivals, and one seat for
-- you. With p_share, the land2grid test logins see it too.
create or replace function public.auction_practice(p_share boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; buyer uuid; dev uuid;
begin
  if not public.is_staff() then perform auction.fail('not_yours'); end if;
  if p_share then
    select c.id into buyer from public.companies c join public.profiles p on p.company_id = c.id where c.is_test and p.role = 'buyer' and p.status = 'approved' limit 1;
    select c.id into dev from public.companies c join public.profiles p on p.company_id = c.id where c.is_test and p.role = 'partner' and p.status = 'approved' limit 1;
    if buyer is null and dev is null then perform auction.fail('no_test_logins'); end if;
  end if;
  insert into auction.auctions (practice, title, buyer_company, team, created_by) values (true, 'Sample Textiles', buyer, array[auth.uid()], auth.uid()) returning id into v;
  insert into auction.bidders (auction_id, company_id, label, seat, status, on_time, projects, land, grid, rating, tech, app, bot_floor) values
    (v, null, 'Developer A', 3, 'verified', 9, 10, 'reg', 'yes', 'A', 90, '{"f":{"type":"topcon"},"rep":{"kwp":3900}}', 840),
    (v, dev, 'Developer B', 1, 'invited', 8, 10, 'reg', 'app', 'BBB', null, '{}', null),
    (v, null, 'Developer C', 4, 'verified', 2, 5, 'lease', 'app', 'BBB', 54, '{"f":{"type":"perc"},"rep":{"kwp":3600}}', 806),
    (v, null, 'Developer D', 2, 'verified', 7, 10, 'lease', 'yes', 'AA', 76, '{"f":{"type":"topcon"},"rep":{"kwp":3700}}', 847);
  perform auction.write(v, 'created', clock_timestamp());
  return v;
end $$;

-- The buyer's request, once land2grid has opened it for them.
create or replace function public.auction_request(p_id uuid, p jsonb, p_as text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, p_as, 'buyer'); w jsonb; n jsonb;
begin
  if a.phase <> 'request' then perform auction.fail('moved_on'); end if;
  if coalesce(p ->> 'units', '') !~ '^\d{1,5}(\.\d{1,2})?$' or (p ->> 'units')::numeric <= 0 then perform auction.fail('bad_units'); end if;
  if char_length(btrim(coalesce(p ->> 'state', ''))) not between 2 and 40 then perform auction.fail('bad_state'); end if;
  if char_length(btrim(coalesce(p ->> 'start', ''))) not between 2 and 40 then perform auction.fail('bad_start'); end if;
  w := jsonb_build_object('price', auction.whole(p -> 'weights', 'price', 0, 100), 'tech', auction.whole(p -> 'weights', 'tech', 0, 100),
    'track', auction.whole(p -> 'weights', 'track', 0, 100), 'ready', auction.whole(p -> 'weights', 'ready', 0, 100), 'fin', auction.whole(p -> 'weights', 'fin', 0, 100));
  if (select sum(v::integer) from jsonb_each_text(w) e(k, v)) = 0 then perform auction.fail('bad_weights'); end if;
  n := jsonb_build_object('units', (p ->> 'units')::numeric, 'state', btrim(p ->> 'state'), 'start', btrim(p ->> 'start'), 'years', auction.whole(p, 'years', 1, 30));
  update auction.auctions set need = n, cap = auction.whole(p, 'cap', 100, 2000), weights = w, note = null, phase = 'submitted' where id = p_id;
  perform auction.write(p_id, 'requested', clock_timestamp(), null, (p ->> 'cap')::integer, n || jsonb_build_object('weights', w));
end $$;

create or replace function public.auction_return(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, null, 'team');
begin
  if a.phase <> 'submitted' then perform auction.fail('moved_on'); end if;
  if char_length(btrim(coalesce(p_note, ''))) not between 1 and 500 then perform auction.fail('bad_note'); end if;
  update auction.auctions set phase = 'request', note = btrim(p_note) where id = p_id;
  perform auction.write(p_id, 'returned', clock_timestamp(), null, null, jsonb_build_object('note', btrim(p_note)));
end $$;

-- Date, rules, developers and their records. Can be changed until the
-- start, or when too few opening prices came in.
create or replace function public.auction_schedule(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, null, 'team'); t timestamptz := clock_timestamp(); s timestamptz; ap timestamptz; m int; x int; d jsonb; ids uuid[] := '{}'; co uuid; b uuid; tm uuid[]; k int;
begin
  if auction.phase(a, t) not in ('submitted', 'scheduled', 'short') then perform auction.fail('moved_on'); end if;
  begin s := (p ->> 'starts')::timestamptz; ap := (p ->> 'apply_by')::timestamptz; exception when others then perform auction.fail('bad_date'); end;
  if s is null or not isfinite(s) or s <= t or s > t + interval '1 year' then perform auction.fail('bad_date'); end if;
  if ap is null or ap > s or (ap <= t and not a.practice) then perform auction.fail('bad_apply_by'); end if;
  m := auction.whole(p, 'minutes', 5, 240); x := auction.whole(p, 'extra', 0, 30);
  if x > m then perform auction.fail('bad_extra'); end if;
  if jsonb_typeof(p -> 'bidders') is distinct from 'array' or jsonb_array_length(p -> 'bidders') not between 3 and 50 then perform auction.fail('few_bidders'); end if;
  if a.practice then tm := a.team;
  else
    select array_agg(id) into tm from public.profiles where role in ('admin', 'bd') and status = 'approved' and p -> 'team' ? id::text;
    if tm is null then perform auction.fail('bad_team'); end if;
  end if;
  update auction.auctions set phase = 'scheduled', starts_at = s, ends_at = s + make_interval(mins => m), apply_by = ap, minutes = m, extra = x,
    cut = auction.whole(p, 'cut', 1, 50), team = tm, paused_at = null, auto_added = '0', bot_at = s + interval '6 seconds' where id = p_id;
  for d in select * from jsonb_array_elements(p -> 'bidders') loop
    if coalesce(d ->> 'rating', '') not in ('AA', 'A', 'BBB', 'BB', 'None') then perform auction.fail('bad_rating'); end if;
    k := auction.whole(d, 'on_time', 0, 100000);
    if auction.whole(d, 'projects', 0, 100000) < k then perform auction.fail('bad_record'); end if;
    b := null; co := null;
    if a.practice then
      select id into b from auction.bidders where auction_id = p_id and id::text = d ->> 'id';
    else
      select c.id into co from public.companies c where c.id::text = d ->> 'company' and c.id <> a.buyer_company and not c.is_test
        and exists (select 1 from public.profiles q where q.company_id = c.id and q.role = 'partner' and q.status = 'approved');
      if co is null then perform auction.fail('bad_company'); end if;
      select id into b from auction.bidders where auction_id = p_id and company_id = co;
      if b is null then
        -- A random number, so it says nothing about who was invited first.
        insert into auction.bidders (auction_id, company_id, label, seat)
          select p_id, co, c.name, (select n from generate_series(1, 99) n where n not in (select seat from auction.bidders where auction_id = p_id)
            and n <= greatest(9, jsonb_array_length(p -> 'bidders') + 3) order by random() limit 1) from public.companies c where c.id = co returning id into b;
      end if;
    end if;
    if b is null or b = any (ids) then perform auction.fail('bad_company'); end if;
    ids := ids || b;
    update auction.bidders set on_time = k, projects = (d ->> 'projects')::integer, rating = d ->> 'rating',
      status = case when status <> 'removed' then status when tech is not null then 'verified' when app = '{}' then 'invited' else 'sent' end where id = b;
  end loop;
  update auction.bidders set status = 'removed' where auction_id = p_id and id <> all (ids);
  perform auction.write(p_id, 'scheduled', t, null, null, p);
  -- The made-up rivals send their opening prices.
  for b, k in select id, bot_floor from auction.bidders where auction_id = p_id and status = 'verified' and bot_floor is not null and bid is null order by seat loop
    select * into a from auction.auctions where id = p_id;
    perform auction.place(a, b, least(a.cap, ceil(a.cap * (k + case when k < 810 then 57 else 63 end) / 1000.0)::integer), t, false);
  end loop;
end $$;

-- 6. Applications ------------------------------------------------------
-- What the page read from the files comes from the developer's own browser,
-- so it is only a claim. The reviewer's page reads the files again.
create or replace function public.auction_apply(p_id uuid, p jsonb, p_as text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, p_as, 'bidder'); t timestamptz := clock_timestamp(); me auction.bidders; f jsonb := p -> 'f'; g jsonb := p -> 'files'; k text;
begin
  select * into me from auction.bidders where id = auction.seat(a, p_as)::uuid;
  if auction.phase(a, t) <> 'scheduled' or me.status not in ('invited', 'back') then perform auction.fail('moved_on'); end if;
  if t > a.apply_by and me.status = 'invited' then perform auction.fail('too_late'); end if;
  if length(p::text) > 60000 or jsonb_typeof(f) is distinct from 'object' or jsonb_typeof(g) is distinct from 'object' then perform auction.fail('bad_form'); end if;
  foreach k in array array['rep', 'land', 'lay', 'title', 'gridp'] loop
    if coalesce(g -> k ->> 'path', '') not like a.id || '/' || me.id || '/' || k || '-%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'auction-files' and o.name = g -> k ->> 'path') then perform auction.fail('no_file_' || k); end if;
  end loop;
  if coalesce(f ->> 'type', '') not in ('topcon', 'hjt', 'perc', 'thin', 'poly') or coalesce(f ->> 'almm', '') not in ('yes', 'no')
     or coalesce(f ->> 'land', '') not in ('reg', 'lease', 'none') or coalesce(f ->> 'grid', '') not in ('yes', 'app', 'none')
     or char_length(coalesce(f ->> 'module', '')) not between 1 and 200 or char_length(coalesce(f ->> 'inverter', '')) not between 1 and 200
     or char_length(coalesce(p ->> 'note', '')) > 500 then perform auction.fail('bad_form'); end if;
  perform auction.whole(f, 'count', 1, 999999999), auction.whole(f, 'inverters', 1, 999999999), auction.whole(f, 'pct', 0, 100);
  update auction.bidders set status = 'sent', note = null,
    app = jsonb_build_object('f', f, 'files', g, 'note', p ->> 'note', 'rep', p -> 'rep', 'land', p -> 'land', 'lay', p -> 'lay') where id = me.id;
  perform auction.write(p_id, 'applied', t, me.id, null, jsonb_build_object('f', f, 'files', g));
end $$;

create or replace function public.auction_review(p_id uuid, p_bidder uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, null, 'team'); t timestamptz := clock_timestamp(); b auction.bidders; ok boolean := (p ->> 'ok') = 'true';
begin
  select * into b from auction.bidders where id = p_bidder and auction_id = p_id;
  if auction.phase(a, t) <> 'scheduled' or b.status is null or b.status not in ('sent', 'verified') then perform auction.fail('moved_on'); end if;
  if not a.practice and not auth.uid() = any (a.team) then perform auction.fail('not_named'); end if;
  if ok then
    if coalesce(p ->> 'land', '') not in ('reg', 'lease', 'none') or coalesce(p ->> 'grid', '') not in ('yes', 'app', 'none') then perform auction.fail('bad_form'); end if;
    update auction.bidders set status = 'verified', tech = auction.whole(p, 'tech', 0, 100), land = p ->> 'land', grid = p ->> 'grid', note = null where id = p_bidder;
  else
    if char_length(btrim(coalesce(p ->> 'note', ''))) not between 1 and 500 then perform auction.fail('bad_note'); end if;
    update auction.bidders set status = 'back', tech = null, note = btrim(p ->> 'note') where id = p_bidder;
  end if;
  perform auction.write(p_id, case when ok then 'verified' else 'sent_back' end, t, p_bidder, null, p);
end $$;

-- 7. Bidding -----------------------------------------------------------
create or replace function public.auction_bid(p_id uuid, p_paise integer, p_sure boolean default false, p_as text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, p_as, 'bidder'); me auction.bidders; t timestamptz; ph text;
begin
  -- The server's clock, read after the row is locked: nothing lands late.
  t := clock_timestamp(); ph := auction.phase(a, t);
  select * into me from auction.bidders where id = auction.seat(a, p_as)::uuid;
  if ph not in ('scheduled', 'live') then perform auction.fail('closed'); end if;
  if me.status <> 'verified' then perform auction.fail('not_verified'); end if;
  if p_paise is null or p_paise < 1 or p_paise > a.cap then perform auction.fail('over_limit'); end if;
  -- The same price again is a repeat of a request whose answer got lost.
  if p_paise is distinct from me.bid then
    if ph = 'live' then
      if me.bid is null then perform auction.fail('no_opening'); end if;
      if a.paused_at is not null then perform auction.fail('paused'); end if;
      if p_paise > me.bid - a.cut then perform auction.fail('not_lower'); end if;
    end if;
    if p_paise < coalesce(me.bid, a.cap) * 0.9 and not coalesce(p_sure, false) and (ph = 'live' or p_paise < a.cap * 0.5) then perform auction.fail('sure'); end if;
    if ph = 'live' and t - me.bid_at < interval '1 second' then perform auction.fail('slow_down'); end if;
    perform auction.place(a, me.id, p_paise, t, ph = 'live');
  end if;
  return public.auction_view(p_id, p_as);
end $$;

-- One made-up rival lowers its price now and then. Practice only.
create or replace function auction.rival(p_id uuid) returns void language plpgsql set search_path = '' as $$
declare a auction.auctions; b auction.bidders; t timestamptz; lowest int;
begin
  select * into a from auction.auctions where id = p_id for update;
  t := clock_timestamp();
  if not a.practice or a.bot_at > t or a.paused_at is not null or auction.phase(a, t) <> 'live' then return; end if;
  update auction.auctions set bot_at = t + make_interval(secs => 6 + random() * 8) where id = p_id;
  select * into b from auction.bidders where auction_id = p_id and status = 'verified' and bot_floor is not null
    and bid - a.cut >= ceil(a.cap * bot_floor / 1000.0) order by random() limit 1;
  if b.id is null then return; end if;
  lowest := ceil(a.cap * b.bot_floor / 1000.0);
  perform auction.place(a, b.id, greatest(lowest, b.bid - greatest(a.cut, 2 + floor(random() * 4)::integer)), t, true);
end $$;

create or replace function public.auction_control(p_id uuid, p_what text, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, null, 'team'); t timestamptz := clock_timestamp(); ph text := auction.phase(a, t); d jsonb := jsonb_build_object('reason', left(btrim(p_reason), 500));
begin
  if not a.practice and a.phase = 'scheduled' and not auth.uid() = any (a.team) then perform auction.fail('not_named'); end if;
  if p_what = 'pause' and ph = 'live' and a.paused_at is null then
    update auction.auctions set paused_at = t where id = p_id; perform auction.write(p_id, 'paused', t, null, null, d);
  elsif p_what = 'resume' and a.paused_at is not null then
    update auction.auctions set ends_at = ends_at + (t - paused_at), paused_at = null where id = p_id; perform auction.write(p_id, 'resumed', t, null, null, d);
  elsif p_what = 'add' and ph = 'live' then
    update auction.auctions set ends_at = ends_at + interval '5 minutes' where id = p_id; perform auction.write(p_id, 'added', t, null, null, d || '{"minutes":5}');
  elsif p_what = 'compare' and ph = 'short' and exists (select 1 from auction.bidders where auction_id = p_id and status = 'verified' and bid is not null) then
    update auction.auctions set phase = 'closed' where id = p_id; perform auction.write(p_id, 'compare_sealed', t, null, null, d); perform auction.seal(p_id);
  elsif p_what = 'cancel' and ph not in ('decided', 'cancelled') then
    if not a.practice and coalesce(btrim(p_reason), '') = '' then perform auction.fail('bad_note'); end if;
    update auction.auctions set phase = 'cancelled' where id = p_id; perform auction.write(p_id, 'cancelled', t, null, null, d);
  else perform auction.fail('moved_on'); end if;
end $$;

-- 8. The buyer's choice ------------------------------------------------
create or replace function public.auction_choose(p_id uuid, p_bidder uuid, p_reason text default null, p_as text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a auction.auctions := auction.take(p_id, p_as, 'buyer'); t timestamptz := clock_timestamp(); n bigint; r text := nullif(left(btrim(coalesce(p_reason, '')), 500), '');
begin
  if auction.phase(a, t) <> 'closed' then perform auction.fail('moved_on'); end if;
  perform auction.seal(p_id);
  if p_bidder is not null then
    select k.place into n from auction.ranking(p_id) k where k.bidder_id = p_bidder;
    if n is null then perform auction.fail('bad_company'); end if;
  end if;
  if coalesce(n, 0) <> 1 and r is null then perform auction.fail('need_reason'); end if;
  update auction.auctions set phase = 'decided', chosen = p_bidder, reason = r, decided_at = t where id = p_id;
  perform auction.write(p_id, 'chosen', t, p_bidder, null, jsonb_build_object('place', n, 'reason', r));
end $$;

-- 9. The full record ---------------------------------------------------
-- Every entry, and whether each fingerprint still matches. bad_no is the
-- first entry that was altered, if any.
create or replace function public.auction_record(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a auction.auctions; l auction.log; prev text := ''; n int := 0; bad int; rows jsonb;
begin
  select * into a from auction.auctions where id = p_id;
  if a.id is null or auction.seat(a, null) is distinct from 'team' then perform auction.fail('not_yours'); end if;
  if a.phase = 'scheduled' or (not a.practice and not auth.uid() = any (a.team)) then perform auction.fail('moved_on'); end if;
  for l in select * from auction.log where auction_id = p_id order by no loop
    n := n + 1;
    if bad is null and (l.no <> n or l.hash <> auction.fingerprint(prev, l)) then bad := l.no; end if;
    prev := l.hash;
  end loop;
  if bad is null and (n <> a.last_no or prev <> a.last_hash) then bad := n + 1; end if;
  select jsonb_agg(jsonb_build_object('no', x.no, 'at', x.at, 'who', coalesce(p.full_name, p.email), 'what', x.kind, 'developer', b.label, 'paise', x.paise, 'detail', x.detail, 'fingerprint', x.hash) order by x.no)
    into rows from auction.log x left join public.profiles p on p.id = x.actor left join auction.bidders b on b.id = x.bidder_id where x.auction_id = p_id;
  return jsonb_build_object('title', a.title, 'practice', a.practice, 'intact', bad is null, 'bad_no', bad, 'last', prev, 'rows', rows);
end $$;

-- 10. Moving a practice auction along ----------------------------------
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

-- 11. Files ------------------------------------------------------------
-- Private bucket. Path: <auction id>/<bidder id>/<kind>-<random>.<ext>.
insert into storage.buckets (id, name, public, file_size_limit) values ('auction-files', 'auction-files', false, 41943040)
on conflict (id) do update set public = false, file_size_limit = 41943040;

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
    and x[3] ~ '^(rep|land|lay|title|gridp)-[a-z0-9]{8,40}\.(pdf|kml|kmz|dwg|dxf|png|jpg|jpeg)$'
    and (select count(*) from storage.objects o where o.bucket_id = 'auction-files' and o.name like x[1] || '/' || x[2] || '/%') < 60;
end $$;

drop policy if exists "auction-files: own or staff can read" on storage.objects;
create policy "auction-files: own or staff can read" on storage.objects for select to authenticated
  using (bucket_id = 'auction-files' and public.auction_file_ok(name, false));
drop policy if exists "auction-files: own application can upload" on storage.objects;
create policy "auction-files: own application can upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'auction-files' and public.auction_file_ok(name, true));
-- No update or delete: what was sent stays as it was sent.

-- 12. Function privileges ----------------------------------------------
revoke execute on all functions in schema auction from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'auction\_%' loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
