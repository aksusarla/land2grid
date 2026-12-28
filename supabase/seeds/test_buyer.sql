-- Test buyer: a clearly labelled test company with three made-up sites.
-- Run in Supabase > SQL Editor after 20261227_buyer_accounts.sql and
-- 20261228_buyer_sites.sql. Safe to re-run: it adds only what is missing.
-- It creates no login. See "Seeing it as a customer" in
-- docs/BUYER_DASHBOARD.md.
--
-- To remove it all, delete the company "land2grid test buyer" in Admin.

insert into public.companies (name, is_test)
select 'land2grid test buyer', true
where not exists (select 1 from public.companies where name = 'land2grid test buyer');

update public.companies set is_test = true
where name in ('land2grid test buyer', 'land2grid test partner') and not is_test;

insert into public.buyer_sites (company_id, name, record, measures)
select c.id, s.name, s.record, s.measures
from public.companies c
cross join (values
    ('Sample textile mill, Guntur',
     '{"v":1,"client":"Sample textile mill, Guntur","fund":"own","over":{},"plan":null,"inp":{"tod":{},"oa":{},"state":"AP","category":"industry","sector":"textile","voltage":"33","shape":"247","billMonth":3,"contractDemand":3000,"maxDemand":2150,"powerFactor":0.95,"roofArea":9000,"monthly":[1000000,960000,1060000,1080000,1090000,1010000,1000000,1010000,990000,1020000,980000,1000000]}}'::jsonb,
     '{"units":1016666.6667,"perUnit":7.8174,"loadFactor":0.6819,"solarShare":0.3333,"eveningShare":0.1667,"pf":0.95,"profiled":false}'::jsonb),
    ('Sample mall, Hyderabad',
     '{"v":1,"client":"Sample mall, Hyderabad","fund":"own","over":{},"plan":null,"inp":{"tod":{},"oa":{},"state":"TG","category":"commercial","sector":"mall","voltage":"11","shape":"mall","billMonth":0,"contractDemand":900,"maxDemand":800,"powerFactor":0.97,"roofArea":4000,"monthly":[180000,185000,215000,235000,240000,215000,205000,205000,200000,200000,185000,180000]}}'::jsonb,
     '{"units":203750,"perUnit":11.3196,"loadFactor":0.3597,"solarShare":0.5071,"eveningShare":0.2825,"pf":0.97,"profiled":false}'::jsonb),
    ('Sample two-shift plant, Pune',
     '{"v":1,"client":"Sample two-shift plant, Pune","fund":"own","over":{},"plan":null,"inp":{"tod":{},"oa":{},"state":"MH","category":"industry","sector":"engineering","voltage":"33","shape":"two","billMonth":3,"contractDemand":2500,"maxDemand":2100,"powerFactor":0.98,"roofArea":15000,"monthly":[640000,620000,680000,700000,710000,660000,640000,640000,650000,660000,630000,640000]}}'::jsonb,
     '{"units":655833.3333,"perUnit":12.1,"loadFactor":0.4365,"solarShare":0.4545,"eveningShare":0.2273,"pf":0.98,"profiled":false}'::jsonb)
  ) as s(name, record, measures)
where c.name = 'land2grid test buyer'
  and not exists (select 1 from public.buyer_sites b where b.company_id = c.id and b.name = s.name);

select c.name as company, b.name as site, b.checked_at
from public.buyer_sites b join public.companies c on c.id = b.company_id
where c.is_test order by b.name;
