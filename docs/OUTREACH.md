# Outreach: emails from the website

`/workspace/outreach/`, for admin and BD accounts.

1. **People** come live from the team's Google Sheet. The sheet stays the one list of contacts.
2. **Write:** Claude drafts an email from the contact's row and the sheet's template, or the template is filled in as it is.
3. **Approve:** a person reads, edits and approves every email. Nothing goes out without that.
4. **Send:** a schedule sends approved emails a few at a time, Monday to Friday, 10 am to 5 pm India time, up to a daily limit. It starts at 10 a day and can't go above 50.
5. **Follow up:** one follow-up after 6 days, only if there is no reply.
6. **Record:** every send, reply, bounce and opt-out is added to the sheet's Log, which sets the contact's status and next date.

It stops by itself for anyone who replies, bounces, asks to stop, or is marked "Do not contact" in the sheet. If the mailbox can't be read, follow-ups wait. If the sheet can't be read, nothing is sent. If 3 or more emails bounce in a week, and that is over 5%, all sending pauses.

## Which mailbox to send from

| Service | First-contact email |
|---|---|
| Resend (the site's account emails) | [Not allowed](https://resend.com/legal/acceptable-use): recipients must have opted in. Using it here could shut down sign-up emails too. |
| GoDaddy email (land2grid.com today) | [Not allowed without prior written consent](https://www.godaddy.com/legal/agreements/universal-terms-of-service-agreement) (section 18). GoDaddy can suspend the mailboxes and the domain. |
| Google Workspace | [Bans mass unsolicited email](https://workspace.google.com/terms/use_policy/). Individual, relevant emails in small numbers are a lower risk, not a guarantee. |

So use a Google Workspace mailbox. Set it up on a subdomain, such as `team.land2grid.com`, so today's GoDaddy mail keeps working. Use it openly as land2grid, never to hide who is writing.

## Staying out of spam

- Write to people about their own listing or their own office's job. Never load a bought or scraped list.
- Keep to 10 a day for the first two weeks, then raise it slowly.
- Gmail's own line is a [spam complaint rate under 0.1%](https://support.google.com/a/answer/14229414), and never 0.3%.
- For volume, call the contacts without an email, and give landowners a form on the website so that they write first.
- India's data protection rules on notice and consent apply from [13 May 2027](https://www.hlc.com/en/publications/indias-digital-personal-data-protection-act-2023-brought-into-force-). Have a lawyer check the process before then, above all for private landowners.

## Setup

1. **Mailbox.** Create the Google Workspace mailbox. In the Google Admin console, turn on DKIM for the domain, and add the SPF, DKIM and DMARC records it gives you where the domain's DNS is managed. Turn on 2-step verification for the mailbox and create an [app password](https://support.google.com/accounts/answer/185833).
2. **Database.** Run `supabase/migrations/20261227_outreach.sql` once. Sending starts paused.
3. **Sheet.** In the tracker, open **Extensions > Apps Script** and paste `docs/outreach-sheet-script.gs`. In **Project Settings > Script properties**, add `SECRET` with a long random value. Then **Deploy > New deployment > Web app**, run as you, access "Anyone". Copy the address it gives you. After changing the script, deploy a new version. In the sheet's **Settings**, add team names spelled as on their website accounts.
4. **Sender.** Deploy `supabase/functions/outreach` with JWT verification **off** (it checks every caller itself). In **Edge Functions > Secrets**, add:

   | Secret | Value |
   |---|---|
   | `OUTREACH_MAIL_USER` | The mailbox address |
   | `OUTREACH_MAIL_PASS` | Its app password |
   | `OUTREACH_SHEET_URL` | The web app address from step 3 |
   | `OUTREACH_SHEET_SECRET` | The `SECRET` from step 3 |
   | `OUTREACH_SECRET` | Another long random value, for the schedule |
   | `ANTHROPIC_API_KEY` | From [platform.claude.com](https://platform.claude.com). Optional: without it, only templates work |

   Never put any of these in this repository. It is public.
5. **Schedule.** Turn on the `pg_cron` and `pg_net` extensions, then run this once with the same `OUTREACH_SECRET`:

   ```sql
   select cron.schedule('outreach', '*/10 * * * *', $job$
     select net.http_post(
       url := 'https://<project-ref>.supabase.co/functions/v1/outreach',
       headers := jsonb_build_object('Content-Type', 'application/json', 'x-outreach-secret', '<OUTREACH_SECRET>'),
       body := '{"action":"run"}'::jsonb,
       timeout_milliseconds := 120000
     );
   $job$);
   ```

   To stop it: `select cron.unschedule('outreach');`
6. **Test.** On the page, open **Connections**, test them, and send yourself a test email. Check that it lands in the inbox and that SPF, DKIM and DMARC all pass. Then an admin presses **Start sending**.

## Claude

Drafts use Claude Opus 5.6. If it declines a request, the API retries on another Claude model. Contact names, listings and notes from the sheet are sent to Anthropic to write each draft; email addresses and phone numbers in their own columns are not. The model needs Anthropic's standard 30-day data retention.
