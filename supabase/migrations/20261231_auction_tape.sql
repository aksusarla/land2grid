-- ---------------------------------------------------------------
-- Reverse auction: price history for the live chart (December 2026)
-- ---------------------------------------------------------------
-- Run once in Supabase > SQL Editor, after 20261230_reverse_auction.sql.
-- Safe to re-run. It adds one read-only function and changes nothing else,
-- so it can be run while an auction is on.
--
-- Each person gets only the prices they can already see on their screen:
--   buyer      every price, by bidder number, never a name
--   developer  their own prices only
--   land2grid  every price, if they are named for the auction
-- Nothing is returned before the start, and opening prices are stamped with
-- the start time, so nobody learns who sent theirs first.
-- Without this function the chart still works, from when the page is opened.
-- ---------------------------------------------------------------
create or replace function public.auction_tape(p_id uuid, p_as text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a auction.auctions; s text;
begin
  select * into a from auction.auctions where id = p_id;
  s := case when a.id is not null then auction.seat(a, p_as) end;
  if s is null then perform auction.fail('not_yours'); end if;
  if auction.phase(a, clock_timestamp()) not in ('live', 'closed', 'decided') then return '[]'; end if;
  if s = 'team' and not a.practice and not auth.uid() = any (a.team) then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_array(x.k, x.at, x.paise) order by x.no) from (
    select l.no, greatest(l.at, a.starts_at) as at, l.paise,
      case when s = 'buyer' then b.seat::text when s = 'team' then b.id::text else 'me' end as k
    from auction.log l join auction.bidders b on b.id = l.bidder_id
    where l.auction_id = p_id and l.kind in ('opening', 'bid') and b.status = 'verified' and (s in ('buyer', 'team') or b.id::text = s)
    order by l.no desc limit 3000) x), '[]');
end $$;
revoke execute on function public.auction_tape(uuid, text) from public, anon;
grant execute on function public.auction_tape(uuid, text) to authenticated;
