# Proposal: report-card-flag-source

## Decisions to check

1. **Production behaviour can change. The owner should check `/admin/flags` before merge.** After the fix the admin (database) values decide everything. Merging is pre-approved on reviewer signoff, but this visible change is the owner's call.

   | What `/admin/flags` shows | Today | After |
   | ------------------------- | ----- | ----- |
   | Job ready > Report Card **Off** | Share button hidden, but shared `/u/<slug>` cards and their images stay public; `/reports/report-card` and the Profile PDF link still work (the last two only if `NEXT_PUBLIC_FF_INTERVIEW=true`) | **Already shared public cards disappear (404)**; PDF page 404s, PDF link hidden, actions refuse |
   | All four flags below **On**, `NEXT_PUBLIC_FF_INTERVIEW` not `true` on Vercel | Share button shows, sharing fails with "Disabled", PDF page 404s, PDF link hidden | **Report card starts working for users** (sharing, PDF page, PDF link) |
   | Report Card On, but any of the three interview flags **Off**, `NEXT_PUBLIC_FF_INTERVIEW=true` | Share button hidden; PDF page, PDF link and share actions still work | PDF page 404s, PDF link hidden, actions refuse. Public cards stay up |
   | All four On and `NEXT_PUBLIC_FF_INTERVIEW=true` | Works | No change |

   The four flags: Job ready > **Report Card**; Interview > **Enabled**, **Progress tracking**, **Job-ready verdict**.

   What to check: (a) the four values on `/admin/flags`; (b) whether Vercel Production has `NEXT_PUBLIC_FF_INTERVIEW=true` (`PRODUCTION_CHECKLIST.md` still lists setting it as a pending owner action). Neither can be read from the repository. To keep public cards online, make sure Report Card is On.

2. **Public cards keep depending on the Report Card flag alone** (recommended, as today). `/u/<slug>` does not also require the three interview flags, so turning mock interviews off does not take down cards users already published. Say if it should.

3. **Variable name.** The request mentions `NEXT_PUBLIC_FF_REPORT_CARD`. The code reads `NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD` (`lib/featureFlags.ts`). `NEXT_PUBLIC_FF_REPORT_CARD` is read nowhere. With the real one unset, the env default is **on**.

## Problem Statement
The report card feature is gated from two sources. The UI (home Share button, mock-interview landing page) reads the admin flags stored in MongoDB. Every server gate (share actions, PDF report page, public `/u/<slug>` page and image) reads the build-time env flags. They can disagree: the button is offered and the action refuses, or an admin turns the feature off and public cards stay online.

## Where the report card is gated today

| Place | What it controls | Flags checked | Source |
| ----- | ---------------- | ------------- | ------ |
| `lib/featureFlags.ts` (`jobReady.reportCard`) | Definition and default | `NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD !== "false"` | Env |
| `lib/reportCard/enabled.ts` `isReportCardEnabled` | Shared server gate | reportCard, interview.enabled, progressTracking, jobReadyVerdict | Env |
| `app/report-card-actions.ts` `getMyReportCardState` | Server action: card state | via `isReportCardEnabled` | Env |
| `app/report-card-actions.ts` `shareReportCard` | Server action: publish | via `isReportCardEnabled` | Env |
| `app/report-card-actions.ts` `stopSharingReportCard` | Server action: unpublish | via `isReportCardEnabled` | Env |
| `app/reports/report-card/page.tsx` (PR #60) | PDF print page | via `isReportCardEnabled` | Env (the DB flags returned by `requireReportUser` are ignored) |
| `app/profile/DownloadDataSection.tsx` | "Report card (PDF)" link | via `getMyReportCardState` | Env |
| `app/u/[slug]/page.tsx` (metadata and page) | Public card | reportCard only | Env |
| `app/u/[slug]/opengraph-image.tsx` | Public link-preview image | reportCard only | Env |
| `app/components/home/JobReadyCard.tsx` | "Share my report card" button | reportCard, jobReadyVerdict (interview flags via the summary it sits in) | DB |
| `app/components/mockInterview/landingContent.ts` (fed by `app/mock-interview/layout.tsx`) | Signed-out marketing copy and FAQ | reportCard, jobReadyVerdict, progressTracking, interview.enabled | DB |
| `/admin/flags` (`app/feature-flags-actions.ts`) | The admin toggle | all | DB |

Not gated, and unchanged: the data export (`lib/export/data.ts`, `lib/export/allData.ts`) includes the user's own card; `lib/auth.ts` deletes cards on unverified-account replacement. No API route, nav link or sitemap entry gates the report card.

## Goals
- One source for every report card gate: the admin (DB) flags, falling back to env defaults only if the database cannot be read.
- UI and server agree.

## Non-Goals
- Other features that still gate server code on env flags (interview progress, learning plan, job-ready/CV, job match). This includes the progress data behind the home verdict and the CV skills added to a card at share time; these can still disagree with the admin page and are a separate fix.
- Changing which flags the report card depends on, the admin page, or `lib/admin/flagMeta.ts`.
- New env vars, data migration, or changing stored flag values.

## Acceptance Criteria
- [ ] With Report Card Off in the admin flags (env default on): `/u/<slug>` returns 404 with the generic noindex title, its `opengraph-image` returns 404, `/reports/report-card` returns 404, the three report card actions refuse (state reads as not shared), and no card is read or written.
- [ ] With all four flags On in the admin flags and env `NEXT_PUBLIC_FF_INTERVIEW` unset: sharing succeeds, `/reports/report-card` renders for an active card, the card state reads as shared, and `/u/<slug>` renders.
- [ ] With Report Card On but any of interview Enabled, Progress tracking or Job-ready verdict Off in the admin flags: the three actions refuse and `/reports/report-card` returns 404, while `/u/<slug>` and its image still render.
- [ ] If the flags cannot be read from the database, every report card gate uses the env defaults and does not throw.
- [ ] The Profile "Report card (PDF)" link, the home Share button and the landing copy follow the admin flags, matching the server.
- [ ] `FEATURE_FLAGS.md` states that the admin value decides the report card gates and that `/u/*` depends on the Report Card flag alone. No new env var is added.

## Background
`lib/featureFlags.ts` supplies env "factory defaults". `lib/featureFlagOverrides.ts` `getFeatureFlags()` is documented as the runtime source of truth: it reads MongoDB (`settings` / `featureFlags`), caches for 30 seconds, and seeds a missing document from the env defaults. Two env-then-DB resolvers already exist: `resolvedFlags()` in `lib/export/enabled.ts` (used by `app/reports/gate.ts`) and `isRoundsPracticeEnabled()` in `lib/interview/roundsFlag.ts`; `getAllFeatureFlags()` does the same for the UI.

Because the document is seeded with every value on first read, a stored value wins over a later env change.
