# Partner workspace

What an approved partner gets after logging in, and what an admin has to switch on for each part. Every page reads the per-state roadmaps that the admin page publishes to `partner-files/states/<slug>.html` (Connectivity tab, upload the dashboard). Access is enforced in the database, not in the browser.

| Tab | Page | Needs |
|---|---|---|
| Overview | `documents.html` | Nothing new. Set each project's current step on the admin page (Projects tab) so progress shows. |
| Documents | `portal-documents.html` | Run `supabase/migrations/20261213_workspace_documents.sql` once. |

## Overview

For each project the partner's company has with land2grid:

- **Step N of T** on the state roadmap, with a percentage and one bar for each lane (Approvals, Land, Grid connection, Open access and sale).
- **Now:** the current step, who it's with, its statutory time limit, how long the project has been in it (counted from when the step was last set), and the roadmap's risk note.
- **Next:** the steps that follow on the roadmap.
- **Have ready:** the documents the current step asks for, or the next steps' if it asks for none.

Steps numbered before the current one count as done, the same rule the roadmap viewer uses.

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
