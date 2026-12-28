# Accounts and secure project access: setup and deployment

This covers company self-registration, email verification, admin
approval and locked-down project data. It builds on the existing
Supabase setup in `docs/ADMIN_SETUP.md`.

## How it works

| Who | What they can see | Enforced by |
|---|---|---|
| Visitor (not logged in) | Public site, Live Projects preview (per-state counts and total MW, sample cards), sample flowchart | `projects` has no `anon` grant; `public_pipeline_summary()` returns totals only |
| Registered, **pending** / rejected / suspended | Their own account page. Nothing confidential | `is_approved()` in every policy |
| **Approved** user | Their own company's projects, documents and progress. Sites staff have opened to partners, as state, MW and status only (`available_sites()`). Every state flowchart | RLS on `projects`, `documents`, `project_progress`, Storage `partner-files` |
| BD team | Above, plus approve/reject/suspend **users**, manage projects and companies | `is_staff()`, `admin_set_account_status()` |
| Admin | Everything, including staff accounts and the full connectivity file | `is_admin()` |

Key points:

- **The database decides.** GitHub Pages serves static files and can't
  protect a URL, so no confidential data is in the HTML, JavaScript or
  repository. Every confidential read goes to Supabase, which checks the
  person's session, role and status on every request. Hiding a button
  in the browser is cosmetic only.
- **Personal email domains are refused by the database** (a trigger on
  `auth.users`), not just the form. The list lives in
  `public.personal_email_domains`; add a row to block another provider.
  This applies to admin invites as well, so staff need company addresses.
  Existing accounts are unaffected.
- **Registration doesn't grant access.** New accounts are `pending`
  until staff approve them on `admin.html` > Users. Approval gives
  flowchart access; projects, documents and progress follow the
  company assigned to the user. A developer with no company, or whose
  company has no linked projects, sees no projects.
- **Suspension is immediate.** Status is checked on every query, so a
  suspended user loses data access straight away, even with an open tab.
- **Passwords and codes** are handled by Supabase Auth (bcrypt hashes,
  one-time codes stored hashed and expiring). This project never sees or
  stores them.
- **Audit log.** Every registration, invite, status, role and company
  change is recorded in `public.account_events` (staff-readable) and
  shown in each user's panel on `admin.html`.

## One-time deployment steps

Do these in order. Steps 1 to 3 should happen together with the website
deploy (merging the pull request), because the database change makes
project data private and the old Live Projects page would show an error
until the new page is live.

### 1. Run the database migration

Supabase > **SQL Editor** > New query > paste the whole of
`supabase/migrations/20261212_accounts_and_access.sql` > **Run**.

It's safe to re-run. Existing accounts are marked **approved**, so no
one currently working loses access.

### 2. Deploy the updated Edge Function

Supabase > **Edge Functions** > `admin-users` > replace the code with
`supabase/functions/admin-users/index.ts` > **Deploy**. Invites are now
approved automatically and recorded in the audit log, and suspended staff
can't use the function.

### 2b. Deploy the company-check Edge Function

Supabase > **Edge Functions** > **Create a new function** named exactly
`company-check` > paste `supabase/functions/company-check/index.ts` >
**Deploy**. Nothing to configure. When staff open **Users** on
`admin.html`, new registrations are checked automatically in the
background and get a **Strong / Check / Risky** rating, from:

- whether the domain is on the community list of throwaway email
  services (about 11,000 domains, refreshed every 6 hours),
- whether the domain has a mail server (and which provider),
- whether there's a live website, and whether it's a parked "for sale" page,
- how long ago the domain was registered (public RDAP registry data),
- whether the domain resembles the company name they typed,
- whether the domain is listed on one of your companies.

It uses only free public services (Cloudflare DNS, rdap.org, GitHub) and
never contacts the person. The rating is advice; approval stays manual.
Staff can re-run a check from the user's panel.

### 3. Merge the pull request

GitHub Pages publishes the site from `main` within a minute or two.

### 4. Set up email sending (required before opening registration)

Supabase's built-in email only delivers to members of your Supabase
team, at a very low hourly limit. Real users need a custom SMTP sender.

Recommended: **Resend** (free tier: 3,000 emails/month, 100/day; paid
from about US$20/month for 50,000). Alternatives: Amazon SES (about
US$0.10 per 1,000), Zoho ZeptoMail, Brevo, Postmark, or your existing
Google Workspace / Microsoft 365 SMTP.

1. Create the account and verify the sending domain. Resend's records sit on `send.` and `resend._domainkey.`, so the
   existing Titan (GoDaddy) mail records are untouched. Add the DNS records (SPF, DKIM, and ideally DMARC) the
   provider gives you at your domain registrar.
2. Supabase > **Authentication** > **Emails** > **SMTP Settings** >
   enable custom SMTP. Sender email: `noreply@land2grid.com`,
   sender name `land2grid`, plus the host, port, username and password
   from the provider. The SMTP password stays in Supabase; it is never
   in this repository.
3. Supabase > **Authentication** > **Rate Limits**: raise "emails per
   hour" from the default 30 to suit you (for example 100).

### 5. Authentication settings

Supabase > **Authentication**:

- **Sign In / Providers > Email**
  - **Allow new users to sign up: ON** (it was off for invite-only).
  - **Confirm email: ON.** Never turn this off.
  - **Secure email change: ON.**
  - **Minimum password length: 10**, and **Password requirements:**
    lowercase, uppercase, digits and symbols.
  - **Email OTP expiration: 3600** seconds, **Email OTP length: 6**.
  - **Leaked password protection** (checks HaveIBeenPwned): turn on if
    your plan offers it (Pro plan).
- **URL Configuration**
  - **Site URL:** `https://land2grid.com`
  - **Redirect URLs:** add `https://land2grid.com/verify.html`,
    `https://land2grid.com/login.html` and `https://www.land2grid.com/**`
    if the www domain is used.
- **Sessions:** the defaults (1-hour access token, refreshed
  automatically) are fine. Optionally set an inactivity timeout, e.g.
  7 days, so idle sessions expire.

### 6. Email templates

Branded templates live in `supabase/email-templates/` (subjects in its
README). Supabase > **Authentication** > **Emails** > **Templates**: paste
`confirm-signup.html` into **Confirm signup**, `reset-password.html` into
**Reset password**, `invite-user.html` into **Invite user** and
`change-email.html` into **Change email address**. The confirm-signup
template shows the 6-digit `{{ .Token }}` and a one-click
`{{ .SiteURL }}/verify.html?token_hash={{ .TokenHash }}&type=email` link.
Images load from `https://land2grid.com/assets/brand/land2grid-logo_dark.png`.

### 7. Optional: CAPTCHA against sign-up bots

Supabase > **Authentication** > **Attack Protection** > enable CAPTCHA
with **Cloudflare Turnstile** (free). This needs a small front-end
addition (a Turnstile widget on `signup.html` and `login.html` passing
`captchaToken`); it's not wired in yet. Recommended once the sign-up
page is public and promoted.

### 8. Tell the team

New registrations appear on `admin.html` > **Users** with a count on
the tab. The page opens on pending users automatically. For each one:

1. Look at the authenticity rating and its signals (domain age, mail
   server, website, name match). A green "Domain matches" tag means the
   domain is on a company you've listed (Companies tab > Email domains).
   For a "Check" or "Risky" rating, a quick call or WhatsApp to the
   mobile number they gave settles it.
2. Assign their company (or create it from their registration with one
   click) so they see their company's documents and progress.
3. **Approve**, or **Reject** with a short note. The note is shown to
   them on their account page.

Approved users currently get no automatic "you're approved" email;
let them know, or ask for this as a follow-up (it needs a small Edge
Function or Database Webhook plus the SMTP provider above).

## Rate limiting and abuse protection

- Supabase Auth rate-limits sign-in, sign-up, code verification and
  emails per IP and per project (Authentication > Rate Limits). The
  defaults are reasonable; the email limit is the one to tune.
- The verify page enforces a 60-second resend cooldown, and the
  password reset form gives the same answer whether or not an account
  exists, so neither can be used to discover who has an account.
- The database functions that the public can call
  (`check_signup_email`, `public_pipeline_summary`) return no personal
  or project-level data.

## Secrets and configuration

| Value | Where it lives | Public? |
|---|---|---|
| Supabase project URL | `assets/auth.js` | Yes, by design |
| Supabase publishable key (`sb_publishable_...`) | `assets/auth.js` | Yes, by design. Grants only what RLS allows a visitor |
| Supabase secret / service-role key | Supabase Edge Function environment (automatic) | **Never** in the repo or browser |
| SMTP credentials | Supabase > Authentication > SMTP | **Never** in the repo |

There are no environment variables to set for the website itself.

## Testing checklist

Database access rules can be checked without the website, in the SQL
editor, using the rollback-only test in
`supabase/tests/access_rules_test.sql`: it creates a test user, checks
every rule below, then rolls everything back.

| # | Scenario | Expected |
|---|---|---|
| 1 | Visitor opens the site | Public pages load; header shows Log in / Sign up |
| 2 | Visitor requests `projects` via the API | `permission denied` |
| 3 | Visitor clicks a project or workflow on Live Projects | "Please log in to continue" dialog |
| 4 | Register with `@gmail.com` | Refused by the form and by the database |
| 5 | Register with a company email | Account created, code emailed |
| 6 | Enter the code | Email verified, account shows Pending |
| 7 | Pending user opens Live Projects / portal / API | Preview only / redirected to account / zero rows |
| 8 | Staff approves and assigns a company, user logs in | That company's projects in full, and flowcharts; no other company's projects |
| 9 | Wrong password | Clear error, no detail about which part was wrong |
| 10 | Log out / log out of all devices | Session ends, protected pages redirect to log in |
| 11 | Admin opens Users | Sees everyone, approves / rejects / suspends, audit log updates |
| 12 | User tries to approve themselves via the API | `use_admin_set_account_status` / `cannot_change_own_status` |
| 13 | Desktop and phone widths | Layouts adapt; dialog becomes a bottom sheet on phones |

## Known limitations and next steps

- `data/projects.json` has been removed from the repository, but it is
  still in the public Git history. If the project list there is
  sensitive, rewrite history (e.g. `git filter-repo`) or make the
  repository private (GitHub Pages on a private repo needs a paid plan).
- "You've been approved" and "new registration waiting" notification
  emails are not automated yet.
- Per-project (rather than per-company) document sharing, and SSO for
  large customers, fit the current design and can be added later.
