# Buyer dashboard (`/business/`)

For businesses that buy power: factories, malls, hospitals, offices and
data centres. Developers and EPCs keep using `/workspace/`.

## Who sees what

| | Developer or EPC (`partner`) | Power buyer (`buyer`) | Admin and BD |
|---|---|---|---|
| `/business/` | No, sent to `/workspace/` | Yes | Yes, as a check |
| `/workspace/`, Live Projects, state roadmaps | Yes, once approved | No, sent to `/business/` | Yes |
| Project names, sites and status in the database | Their company's. Sites opened to partners show state, MW and status only | None | Every project |
| Project documents, files and progress | Their company's | None | Every project |
| Bills and results (`buyer_sites`) | None | Their company's | Everyone's |
| Uploaded bills and offer requests | None | Their company's | Everyone's |
| Own profile and own company record | Yes | Yes | Everyone's |

The redirects are for convenience. The database decides access: the rules
are in `supabase/migrations/20261227_buyer_accounts.sql`.

## Turning it on

Do these in order. Running the migration first matters: until it has run,
someone who picks "Buys power" at sign-up is saved as a developer.

1. Supabase > **SQL Editor** > paste the whole of
   `supabase/migrations/20261227_buyer_accounts.sql` > **Run**. It changes
   no existing account and is safe to re-run.
2. Optional check: run `supabase/tests/buyer_access_test.sql` the same
   way. It ends with an error on purpose, so that nothing is kept. All 22
   lines in the message should say PASS.
3. Supabase > **Edge Functions** > `admin-users` > replace the code with
   `supabase/functions/admin-users/index.ts` > **Deploy**. This adds
   "Power buyer" to invites.
4. Merge the pull request.

For bill analysis, landed cost and sizing, also run
`supabase/migrations/20261228_buyer_sites.sql` before that pull request is
merged. The check is `supabase/tests/buyer_sites_test.sql`, with 22 lines
that should say PASS.

## Bills and results

Bill analysis, Landed cost and Solar and battery read one saved record for
each site, so a bill is entered once. A buyer can enter it, or your team can
enter it for them on `/business/bills/`.

- **Checked figures.** Only staff can tick "We have checked these figures
  against the bill". If the buyer changes anything, the tick is cleared.
- **Comparison with similar sites.** It uses checked sites only, one for each
  other company in the same sector, and shows a middle value once five
  companies have one. Cost a unit also needs the same state. The database
  sends the middle values only, never another company's name or row.
- **Prices.** Solar, battery and developer prices are planning estimates.
  Staff can set real ones for a site under "land2grid team: prices and
  routes".
- **Calculations.** `assets/bill/` is copied from the bill analyser. See its
  README before changing anything there.

## The plan, and who pays

Every page works out the same plan two ways: a developer owns the on-site
plant, or the buyer does. **Our pick** is the one worth more over 25 years in
the cautious case (less sun, dearer equipment, no rise in grid tariffs). The
switch on Solar and battery shows the other. On Landed cost, a year's saving is
always after the cost of the plant, so routes the buyer pays for up front don't
look better than they are.

Savings on contract demand and power factor show only when the buyer has given
those figures.

## Offers and uploaded bills

Run `supabase/migrations/20261229_offers_and_available_sites.sql` once. The
check is `supabase/tests/offers_and_sites_test.sql`, with 27 lines that should
say PASS.

- **Offers** (`/business/offers/`). A buyer asks for offers on one site. Staff
  open the same page, set the stage (Received, Checking your bills, Mandate to
  sign, Offers coming in, Offers ready, Closed) and write a reply the buyer
  sees. Each request is also copied to Admin > Enquiries. The page tells buyers
  that no developer sees their name or load until they sign a mandate, and that
  we reply within one business day. Keep to both.
- **Bills.** Buyers can upload PDFs or photos on the Overview (before they have
  a site) and on Bill analysis. Staff open them on Bill analysis, enter the
  figures, then press **Mark as entered**. Files are in the private
  `buyer-bills` bucket. Nobody is emailed about an upload, so check the page.

## Onboarding a buyer

- Send them `https://land2grid.com/signup.html?type=buyer`, which opens
  with "Buys power" selected, or invite them from **Admin** > **Users** as
  a power buyer.
- Before you approve, check the **Role** column says "Power buyer".
  Someone who picked the wrong option can be changed there. Approving a
  company as a developer shows it the sites opened to partners.
- Assign their company, then approve.

## Seeing it as a customer

Two test logins, each with its own test company. Use a private window or a
second browser profile, because one browser holds one login at a time.

- **Developer:** `developer@land2grid.com`, company "land2grid test partner".
  Like any approved developer, it sees only its own company's projects.
  The test company is set on three real ones.
- **Power buyer:** `consumer@land2grid.com`, company "land2grid test buyer",
  with three made-up sites from `supabase/seeds/test_buyer.sql`.

Only invite or sign up addresses that have an inbox. Emails that bounce can
get sending restricted for the whole project. To switch a test login off,
use **Admin** > **Users** > **Suspend**.

The test sites start as "not checked". Tick the check as staff to see the
other state. Test companies never count in comparisons.

## Adding a page

Add it to `PAGES` in `assets/business-core.js` and call
`L2G_BUSINESS.boot('<page id>')` from the page's script. Any new table that
holds buyer data needs its own row-level security: the buyer's company and
staff only.
