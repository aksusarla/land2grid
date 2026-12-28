-- ---------------------------------------------------------------
-- Reverse auction: every price must be confirmed (January 2027)
-- ---------------------------------------------------------------
-- Run once in Supabase > SQL Editor, after 20261231_auction_tape.sql and
-- after the matching page is live. Safe to re-run. If you ever re-run
-- 20261230_reverse_auction.sql, run this again after it.
--
-- Before: only a cut of more than 10% had to be confirmed.
-- Now: the database refuses any new price that wasn't confirmed, whatever
-- page or script sent it, and the log entry says it was confirmed. The entry
-- is covered by the receipt's fingerprint, so neither side can change it.
-- ---------------------------------------------------------------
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

revoke execute on function auction.place(auction.auctions, uuid, integer, timestamptz, boolean) from public, anon, authenticated;
revoke execute on function public.auction_bid(uuid, integer, boolean, text) from public, anon;
grant execute on function public.auction_bid(uuid, integer, boolean, text) to authenticated;
