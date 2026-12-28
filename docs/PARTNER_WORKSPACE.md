# Partner workspace

What an approved partner gets after logging in, and what an admin has to switch on for each part. Every page reads the per-state roadmaps that the admin page publishes to `partner-files/states/<slug>.html` (Connectivity tab, upload the dashboard). Access is enforced in the database, not in the browser.

Every workspace page uses the app shell in `assets/workspace.css`: a sidebar drawn by `assets/portal-core.js` (company, sections with counts, reference links, the signed-in person) and a top bar with a breadcrumb. These pages don't use the site header and footer partials, so `scripts/build.js` skips them.

| Tab | Page | Needs |
|---|---|---|
| Overview | `/workspace/` | Nothing new. Set each project's current step on the admin page (Projects tab) so progress shows. |
| Available sites | `/workspace/sites/` | Run `supabase/migrations/20261229_offers_and_available_sites.sql` once, then tick the sites to open. |
| Documents | `/workspace/documents/` | Run `supabase/migrations/20261213_workspace_documents.sql` once. |
| Site screening | `/workspace/screening/` | Run `supabase/migrations/20261213c_workspace_screening.sql` once. |
| Estimator | `/workspace/estimator/` | Nothing new. |
| Land bank (land2grid team only) | `/workspace/land-bank/` | Run `supabase/migrations/20261226_land_bank.sql` once, then load the workbook on the page. |
| Updates | `/workspace/updates/` | Run `supabase/migrations/20261213b_workspace_updates.sql` once. For the Monday email, also deploy the `weekly-digest` function and schedule it (below). |

## When something fails to load

A failed request is never shown as an empty list. The page says what couldn't be loaded and offers **Try again** (`P.loadError`, `P.retryHtml` and `P.stateFailed` in `assets/portal-core.js`). "The roadmap isn't published yet" shows only when the file really isn't there. The hint to run a migration shows only to staff, and only when the table doesn't exist.

## Overview

What we need from the partner (only when there is something), the sites open to them, then a card for each of their projects: land, grid and power buyer, and the roadmap step once it is set. Latest updates show when there are any. Selecting a project opens `/workspace/?project=<id>`, which shows, for that project:

- **Step N of T** on the state roadmap, with a percentage and one bar for each lane (Approvals, Land, Grid connection, Open access and sale).
- **Now:** the current step, who it's with, its statutory time limit, how long the project has been in it (counted from when the step was last set), and the roadmap's risk note.
- **Next:** the steps that follow on the roadmap.
- **Have ready:** the documents the current step asks for, or the next steps' if it asks for none.

Steps numbered before the current one count as done, the same rule the roadmap viewer uses.

## Available sites

Partners read only their own company's projects. Everything else in the pipeline shows as a count and MW for each state, unless staff open it.

- **To open a site:** as admin or BD, go to Available sites and tick it. Only projects with no company can be opened, and none is open until someone ticks it.
- **What a partner sees:** state, MW, a short reference, and how far land, grid and buyer have got. The status text is one of a few fixed phrases worked out in the database (`site_status()`), because the text typed in Admin can hold a place or substation name. New wording shows as "Ask us" until it is added there.
- **Asking:** a partner asks about a site or a state. It shows on the same page for staff, who set a status and reply, and in Admin > Enquiries.
- **Handing over:** set the project's company in Admin. It leaves the list and appears among that partner's projects.

Partners who open Live projects are sent here. The full map is for admin, BD and our own teams.

## Documents

One project at a time (picker at the top):

- **Checklist:** every "Documents you give" item on the roadmap, grouped as *Now and next*, *Earlier steps* on this project's own path, *Later steps*, and *Other routes* (earlier steps on alternative routes, such as another land route, that may not apply). Each item has a status: Needed, Sent (awaiting review), Accepted, Changes asked, or Not needed.
- **Upload** against an item, or any other file. Uploading a file with the same name again makes a new version; earlier versions stay downloadable.
- **Staff** (admin or BD) review each item: Accept, Ask for changes (with a note the partner sees), Not needed, or Clear.
- Files sit in the private `project-files` bucket at `<project_id>/<timestamp>-<name>`, 50 MB a file, and download through two-minute signed links.

Who can do what:

| | Staff | Partner, own company's projects | Anyone else |
|---|---|---|---|
| See and download files | All projects | Yes | No |
| Upload | All projects | Yes | No |
| Delete | Any file | Only files they uploaded | No |
| Set review status | Yes | No (they can see it) | No |

The uploader's name is filled in by the database from their profile.

## Updates

A feed of everything that changed on the account's projects, newest first, filterable by project and kind. The database writes the entries itself, so nobody has to remember to post them:

- **Roadmap:** the project's current step was set or changed on the admin page (shown with the step's number and title).
- **Status:** the stage badge, land, grid connectivity or PPA status changed.
- **Document:** a file was uploaded to the document room.
- **Review:** staff accepted a document, asked for changes (with their note), or marked it not needed.
- **Note:** a written update that staff post from the Updates tab.

The Overview shows the five latest updates, and the Updates tab shows how many are new since the person last opened it. Staff can remove an entry. Partners can't post; they see only their own company's projects.

### Monday email

`supabase/functions/weekly-digest` emails each approved partner a summary of the past 7 days on their company's projects. Weeks with nothing new are skipped, and anyone can switch it off on the Updates tab (the email's footer links there). Staff can press **Preview this week's emails** on the Updates tab to see who would get one and what it looks like; nothing is sent from a preview.

To switch it on:

1. Deploy the function: Supabase > Edge Functions > create `weekly-digest`, paste `supabase/functions/weekly-digest/index.ts`, Deploy.
2. Add secrets (Edge Functions > Secrets):
   - `RESEND_API_KEY`: a Resend API key (the same provider as the auth emails, see `docs/AUTH_SETUP.md`). The sending domain must be verified there.
   - `DIGEST_SECRET`: a long random string.
   - Optional `DIGEST_FROM` (default `land2grid <updates@land2grid.com>`) and `SITE_URL` (default `https://land2grid.com`).
3. Turn on the `pg_cron` and `pg_net` extensions (Database > Extensions), then run the `cron.schedule(...)` block at the end of `20261213b_workspace_updates.sql` with the project URL and `DIGEST_SECRET` filled in. It runs every Monday at 09:00 IST.

## Site screening

A partner describes a new site: state, district and village, optional coordinates, MW, land status and acres, buy or lease, how the power will be sold, nearest substation (name, distance, voltage), target commissioning month, and notes.

While they type, a **first read** is built in the browser from that state's published roadmap. It shows:

- the agencies they'll deal with
- the land, grid and open access steps with their time limits
- one-time fees and deposits as the roadmap lists them
- risks to manage
- how many of the state's points are still being confirmed

It restates their inputs (land per MW, distance to the substation) without judging them, and says plainly that it's a first read from published rules, not a site assessment.

**Send to land2grid** saves the request in `site_screenings` and copies it into `enquiries`, so it shows on the admin page's Enquiries tab. Staff reply on the Site screening tab with a status (Received, Under review, Site visit planned, Looks feasible, Not feasible, Closed) and a note, which the partner sees under *Your requests*. A partner sees their own company's requests; staff see all. The requester's company, name and email come from their profile.

## Estimator

Prices every fee on a state's roadmap for the partner's project, line by line. The inputs are MW, capacity utilisation factor (for per-kWh charges), sale model, acres, land deal value and line length, and a partner can start from one of their projects. `assets/portal-pricing.js` does the arithmetic:

- It reads the amount the source text starts with (`Rs 2,00,000`, `Rs 5 lakh`, `50 paise`, `2%`) and the unit (`per MW`, `per kWh`, `per acre`, `per sq m`, `per km`, `per MW per month`, `per application`, `% of market value`). It multiplies only when it understands both.
- Anything else (formulas, "actual cost", a percentage of rent or works cost, deviation charges) is listed with the reason and left out of the totals. Nothing is guessed.
- Losses deducted in kind are shown as percentages, not money.
- Deposits and guarantees that are returned later are totalled separately from fees.
- The same charge repeated on several steps is counted once.
- **Starting selection:** captive and group captive leave out cross-subsidy and additional surcharge (Electricity Act s.42). Conditional lines ("if ...") and short-term open access start unticked. Within a category only the first line of each kind starts ticked, because lines of the same kind (size bands, voltages, sale or lease) are usually alternatives. The partner ticks what applies.
- Where a fee has size bands in MW, the band this project falls in is used, and the line says which. Other alternatives use the first figure, and the line says so.
- Medium-term open access starts unticked, like short-term.
- What the totals leave out (the line, the bay, meters) is named under them.

**Compare all states** runs the same inputs across every published roadmap. Time limits are listed step by step from the roadmap and are not added up, because many steps run in parallel.

The old dashboard's built-in estimator (`D.lib.est`) was admin-only. The 7-state dashboard no longer has it, and this estimator is built only from the per-step fees that partners can already see in the roadmap.

## Land bank

For land2grid's own people only: admin, BD, land, legal and finance. Partners don't see the tab, and the database returns them nothing. The admin page links to it.

- **Map layers:** land leads, 132 kV and larger stations, Telangana 33/11 kV substations, and the 2013 list of 33 kV points in Andhra Pradesh.
- **How well a place is known** shows in the pin: solid for the point in the listing, hollow for a village centre, dashed for a mandal centre. Every local substation is hollow, because each one is matched to a village by name.
- **Shortlist, all leads and details** sit beside the map. `/workspace/land-bank/?lead=AP-002` opens one lead, so it can be shared with a colleague.
- **Updating it:** an admin chooses the land and connectivity workbook at the bottom of the page. The page shows what it found, then replaces the whole bank in one step. Edit the workbook, not the database: the next update overwrites everything.
- **Never commit the workbook, map files or an export to this repository.** It is public.
- **Opening it to partners later:** give them a separate table or function with only the agreed columns. Don't add a partner policy to the `land_bank_*` tables, which hold sellers, prices and exact locations.

### Roles and roadmap views

- **Admin** sees every project and can switch the roadmap's "Show for" view (Everyone, Leadership and partners, Land, Grid, Legal, Finance).
- **Partners and BD** see the Leadership and partners view only; the switch is hidden.
- **Land team, Legal team, Finance team** (`land`, `legal`, `finance` roles, set by an admin on the admin page) are land2grid's own teams. They see every project broadly: the Overview, each project's current step and progress, and Updates, read-only. They can also open the Land bank. They don't get Documents, Site screening, the Estimator, shared links or the admin page. In the roadmap viewer each sees only their team's slice. Database access comes from `supabase/migrations/20261213d_team_roles.sql`.

The view lock is in `assets/workflow.js` (`viewFor`). The roadmap file itself still reaches the browser in full, so the lock keeps the product focused; it isn't a secrecy boundary.
