# Buyer dashboard (`/business/`)

For businesses that buy power: factories, malls, hospitals, offices and
data centres. Developers and EPCs keep using `/workspace/`.

## Who sees what

| | Developer or EPC (`partner`) | Power buyer (`buyer`) | Admin and BD |
|---|---|---|---|
| `/business/` | No, sent to `/workspace/` | Yes | Yes, as a check |
| `/workspace/`, Live Projects, state roadmaps | Yes, once approved | No, sent to `/business/` | Yes |
| Project names, sites and status in the database | Every project | None | Every project |
| Project documents, files and progress | Their company's | None | Every project |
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

## Onboarding a buyer

- Send them `https://land2grid.com/signup.html?type=buyer`, which opens
  with "Buys power" selected, or invite them from **Admin** > **Users** as
  a power buyer.
- Before you approve, check the **Role** column says "Power buyer".
  Someone who picked the wrong option can be changed there. Approving a
  company as a developer shows it the whole pipeline.
- Assign their company, then approve.

## Adding a page

Add it to `PAGES` in `assets/business-core.js` and call
`L2G_BUSINESS.boot('<page id>')` from the page's script. Any new table that
holds buyer data needs its own row-level security: the buyer's company and
staff only.
