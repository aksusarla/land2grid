# Reverse auction (`/auction/`)

Developers lower a tariff for one buyer, ranked on price, technical plan and
delivery record. The page has its own look and opens in a new tab from both
dashboards. Product rules: PRD 5 in Google Drive.

## What people see

| Who | Normally | When there is an auction |
|---|---|---|
| Buyer | "No reverse auction scheduled for you right now", and how to contact us | Their request form, the live offers without names, then the choice |
| Developer | The same message | Their application, their opening price, then their rank and a way to lower their tariff |
| Admin and BD | Practice auctions, and real ones once they are switched on | Set up, check applications, watch, pause, add time, download the record |
| Signed out, or waiting for approval | A log in link, or "We're still checking your account" | Nothing |

**Laptops and desktops only.** On a phone or tablet the front page still shows,
but there is no login, and anyone already logged in is asked to open it on a
laptop. That includes our own team, so pausing needs a laptop too. The check is
`handheld` in `auction/app.js`.

## Turning it on

1. Supabase > **SQL Editor** > run the whole of
   `supabase/migrations/20261230_reverse_auction.sql`. It adds a private
   `auction` schema, the `auction_*` functions and a private `auction-files`
   bucket. It changes nothing that exists and is safe to re-run.
2. Run `supabase/tests/reverse_auction_test.sql`. It ends with an error on
   purpose, so nothing is kept. Every line should say PASS.
3. Merge the pull request.
4. Once the page is live, run
   `supabase/migrations/20270101_auction_confirm_bid.sql`, then the test in
   step 2 again. From then on the database refuses any unconfirmed price.

## Practice auctions

Admin or BD: open `/auction/` and press **Start a practice auction**. You take
each seat in turn with the buttons at the top. Three made-up developers bid
against you. It runs on the same rules and code as a real one, and customers
can't see it. Tick "Also show it to our test logins" to try it as a real buyer
and developer in two other browsers. Those logins must belong to companies
marked `is_test`.

## Real auctions are off

Don't switch them on until a lawyer has answered the CERC question in PRD 5.
There is no button for it. An admin runs this in the SQL Editor:

```sql
update auction.settings set real_on = true;   -- false switches them off again
```

Real auctions also need two-step login for everyone who acts. The page sets it
up with an authenticator app the first time.

**Still to do before the first real one**

- A check by an outside security tester, and three rehearsals.
- An engineer's view on the technical points and the acres-a-MWp check.
- Invitations by email. The site doesn't send any yet, so tell people yourself.
- A final sealed round for very long finishes. For now, extra time stops after
  two hours in all.
- Identity, ownership and independence checks on bidders, done by hand.
- A copy of each finished record stored outside Supabase. Download it after
  each auction until then.
- One active session per bidder.

## How it is protected

- The tables are in the private schema `auction`, which the site's API doesn't
  serve. The `auction_*` functions are the only way in, and each returns only
  what the caller may see. Rivals' names and prices are never sent to a
  developer, so there is nothing behind the blur.
- The database does the ranking, the rules and the clock, with the auction
  locked, so bids are handled one at a time in a certain order.
- Opening prices are hidden from everyone, including us, until the start. In a
  real auction only the people named for it see prices, and first looks are
  recorded.
- Everything is written to `auction.log`, which refuses edits. Each entry has a
  fingerprint that includes the one before it. **Download the full record**
  checks them all and names the first entry that was changed.
- Someone with full database access could still read prices during an auction.
  Keep that to two people who aren't running the deal.
- The page has no analytics or session recording.

## Confirming a price

Every opening price and every bid opens a box first. A drop of more than 10%
(or an opening price under half the limit) has to be typed a second time. The
keyboard starts on **Go back**, and a double click can't run on into Confirm.
If the auction closes, pauses, or the price changes on another screen, the box
shuts and nothing is sent.

There is no code for each bid, on purpose: a late text message could cost
someone the auction. In a real auction a verified developer enters a code from
their authenticator app when they open it, before the clock matters.

## If something goes wrong

- **Trouble during the live round:** press **Pause**. **Resume** gives back the
  lost time.
- **Fewer than three opening prices:** there is no live round. Set a new date,
  or show the buyer the prices you have.
- **The site was down when the clock ran out:** the auction has closed. Cancel
  it, tell everyone, and run it again.
- **A wrong price:** it stands. The bidder confirmed it in a box that showed it
  in figures, in words and as a monthly amount, and the record says so.

## Changing it

`auction/front.js` is the page people see before logging in, with its made-up
example. `auction/chart.js` draws the price chart, the moving ranks and the
rolling numbers. The chart's history comes from `auction_tape()`
(`supabase/migrations/20261231_auction_tape.sql`); without it the chart starts
from when the page is opened. `auction/app.js` draws the rest, `auction/plan.js` has the application form and
checks, `auction/read.js` reads PVSyst, KML and KMZ files. The scoring is
`auction.ranking()` in the migration.

Screens are dark by default, with a light option in the header. Open tabs check
for a new version every five minutes: a buyer's live screen reloads itself, and
everyone else gets a Refresh button so nothing they are typing is lost. For this
to work, change the `?v=` number in `auction/index.html` whenever a file changes.
