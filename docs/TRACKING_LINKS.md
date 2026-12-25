# Tracking links: see which posts and emails bring visitors

PostHog records where each visit came from. Search engines and most
websites send that automatically, but **the LinkedIn app, WhatsApp,
email apps and PDFs usually don't**: those visits show up as `$direct`
(or as `com.linkedin.android` / `com.google.android.gm`). Adding a few
`utm_` tags to the link fixes that. They're plain words in the URL, set
no cookie and identify nobody.

## The three tags

| Tag | What it says | Use these values |
|---|---|---|
| `utm_source` | where the link was posted | `linkedin`, `whatsapp`, `email`, `newsletter`, `youtube`, `event`, `pdf` |
| `utm_medium` | what kind of placement | `social` (posts), `profile` (bio/company page), `message` (DMs, WhatsApp), `signature`, `deck` |
| `utm_campaign` | which post or push | short and lowercase, e.g. `cerc-connectivity-post`, `dec-2026-newsletter`, `re-invest-2027` |

Keep them lowercase with hyphens; `LinkedIn` and `linkedin` count as two
different sources.

## Ready-made links

| Where | Link |
|---|---|
| LinkedIn company page "Website" | `https://land2grid.com/?utm_source=linkedin&utm_medium=profile&utm_campaign=company-page` |
| Founder/team LinkedIn profiles | `https://land2grid.com/?utm_source=linkedin&utm_medium=profile&utm_campaign=team-profile` |
| A LinkedIn post about an insight | `https://land2grid.com/insights/<article>.html?utm_source=linkedin&utm_medium=social&utm_campaign=<article-slug>` |
| Email signature | `https://land2grid.com/?utm_source=email&utm_medium=signature&utm_campaign=signature` |
| WhatsApp message to a lead | `https://land2grid.com/contact.html?utm_source=whatsapp&utm_medium=message&utm_campaign=<lead-or-month>` |
| Pitch deck / PDF | `https://land2grid.com/?utm_source=pdf&utm_medium=deck&utm_campaign=<deck-name>` |
| C&I buyers page in outreach | `https://land2grid.com/for-businesses.html?utm_source=email&utm_medium=message&utm_campaign=<campaign>` |

## Where to see it

PostHog dashboard **Website: visitors, clicks and funnel** > tile
**Visitors by campaign (utm tags)**. In PostHog's Web analytics tab, the
"Channels" and "UTM" tables show the same.
