# KME Documents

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
