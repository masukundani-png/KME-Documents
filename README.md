# KME Documents

**Live demo:** https://masukundani-png.github.io/KME-Documents/ (sample data in your browser)  
**Portfolio:** https://masukundani-png.github.io/

Versioned business documents with review dates, approval and an audit trail. Part of the KME business suite: it shares sign-in with the other KME apps and shares document status with them.

## What it does

- **Library**: contracts, policies, invoices, HR files and reports, searchable by title, tag, text or linked record (for example a purchase order number).
- **Versions**: every change is a new version and the old ones are kept. Adding a version to an approved document withdraws its approval, so the change is approved too.
- **Approval**: a document goes draft, in review, approved. Only the Owner approves, and never the person who wrote the latest version. Approved documents are archived, not deleted. Only a single-version draft can be deleted.
- **Confidential documents**: visible to the Owner only. A manager cannot see, open or change them, and they are left out of every count a manager sees and out of what is shared with other apps. Only the Owner can change the flag.
- **Review dates**: documents past their review date are flagged on the overview and in the library.
- **History**: each document records who did what and when.

## How it connects

KME apps are served from the same origin, so they share browser storage and one sign-in. This app publishes `documents` through `src/lib/kmeSuite.ts`, an identical copy in every KME repo. It shares title, category, status, version, dates and linked record only: never file contents and never confidential documents. KME BI reports documents awaiting approval and overdue for review.

## Limits

This is demo infrastructure. Files are stored as data URLs in browser storage, so each file is limited to 500 KB and the library to a few megabytes in total; the app refuses a save when the browser is full. The confidential flag hides documents in the interface, but anyone with access to the browser's storage can read them. Real confidential documents need server-side storage and access control. There is no preview of PDFs or images, no folders and no e-signature. Demo accounts: `owner@kme.app` or `manager@kme.app`, password `demo1234`.

## Develop

```bash
npm install --legacy-peer-deps
npm run dev      # http://localhost:3000
npm test         # version, approval and visibility rules
npm run lint     # type check
npm run build
```

Rules are pure functions in `src/documents.ts`, covered by `tests/documents.test.ts`.

## Deploy

`.github/workflows/pages.yml` builds with `VITE_BASE=/KME-Documents/` and publishes to GitHub Pages. In the repo settings choose Pages, then source GitHub Actions. Pages on a private repository needs a plan that supports it.

## Live mode with Supabase (real accounts and server storage)

With no keys this app runs as a demo: data and sign-in live in the browser. With a Supabase project it uses real accounts and keeps data on the server, so everyone sees the same records.

**Not yet tested against a real Supabase project.** The SQL (tables, row-level security, triggers) is tested locally against Postgres in `supabase/tests/policies.check.mjs`; the browser code is unit-tested with a fake client. Try it with test data first.

1. Create a project at supabase.com. In Authentication, turn on email sign-in and set the Site URL to `https://masukundani-png.github.io`.
2. In the SQL editor run, in order: `supabase/migrations/0001_profiles.sql`, then the file for this app (`0002_*.sql`). Both are safe to run again. Use the same Supabase project for KME Support and KME Documents so one account works in both.
3. In Authentication, add the users. Everyone starts as **Manager**. Make the first Owner in the SQL editor:
   `update public.profiles set role = 'Owner' where email = 'you@example.com';`
   After that only an Owner can change roles.
4. In this repository open Settings, Secrets and variables, Actions, Variables, and add `VITE_SUPABASE_URL` (Project URL) and `VITE_SUPABASE_ANON_KEY` (the anon / publishable key). Re-run the Pages workflow.
5. The anon key is meant to be public: what each person can do is decided by row-level security in the database. Never put the service_role key in this app or in GitHub variables.

What the database enforces for this app, whatever the browser sends: documents, document_versions, document_events and a private storage bucket named documents are readable only by signed-in staff; the author, status, deadlines/approval and history fields are set by the server; closed or archived records cannot be changed; only the Owner can approve or see confidential records.
Files go to a private storage bucket (10 MB limit, instead of 500 KB in demo mode) and are downloaded through short-lived signed links. Deleting a draft document removes its row but not its stored file; clean those up in the Storage page when needed.

Other KME apps still use the demo sign-in. Signing in here does not sign you in to them yet.
