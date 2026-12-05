# Tasks: job-ready-report-card

## Implementation Checklist
- [x] Add `lib/reportCard/types.ts` (ReportCardDoc, PublicReportCard, ShareInput, SkillLevel, NameFormat)
- [x] Add `jobReady.reportCard` flag in `lib/featureFlags.ts` and `lib/reportCard/enabled.ts`
- [x] Add `lib/reportCard/slug.ts` (`slugify`, `generateSlug` with random suffix)
- [x] Add `lib/reportCard/validate.ts` (name format, LinkedIn URL regex, location <= 80, normalisation)
- [x] Add `lib/reportCard/snapshot.ts` (`formatDisplayName`, `skillLevel`, `buildSkills`, `isImproving`, `buildSnapshot`; no answers/email/userId in output)
- [x] Add `countAnswerScoresForUser` to `lib/interview/answerScoreStore.ts`
- [x] Add unique `slug` and unique `userId` indexes for `reportCards` in `lib/db/indexes.ts`
- [x] Add `lib/reportCard/store.ts` (upsert keeping slug stable, duplicate-slug retry, public projection read, deactivate, `deleteReportCardForUser`)
- [x] Add `lib/reportCard/rateLimit.ts` (IP extraction, page and image limits via `consumeAuthLimit`)
- [x] Add `lib/reportCard/urls.ts` (profile, OG, LinkedIn share and add-to-profile URLs)
- [x] Call `deleteReportCardForUser` from the user deletion in `lib/auth.ts` (best-effort)
- [x] Add `app/report-card-actions.ts` (`getMyReportCardState`, `shareReportCard` recomputing the verdict server-side, `stopSharingReportCard`)
- [x] Add `app/u/[slug]/ReportCardView.tsx` (presentational)
- [x] Add `app/u/[slug]/page.tsx` (rate limit, load, `notFound()`, `generateMetadata` noindex + OG/Twitter)
- [x] Add `app/u/[slug]/not-found.tsx` ("This report is no longer shared")
- [x] Add `app/u/[slug]/opengraph-image.tsx` (Node runtime, 1200x627, 404/429)
- [x] Add `app/components/home/ShareReportCardDialog.tsx` (form, preview, LinkedIn actions, a11y)
- [x] Add `app/components/home/ShareReportCardButton.tsx` (trigger, focus return)
- [x] Render the button in `app/components/home/JobReadyCard.tsx` only when verdict status is "ready" and flag on
- [x] Add scoped `.mono` overrides in `styles/globals.css` only if any accent colour is lost in the mono theme
- [x] Document the flag in `FEATURE_FLAGS.md` and the public route/privacy/rate limit in `SECURITY_NOTES.md`
- [x] Write tests listed in `test.md`

## Notes
- Order: types -> pure helpers -> store/indexes -> rate limit -> actions -> view/page/OG -> dialog/button -> JobReadyCard wiring -> docs.
- `lib/reportCard/store.ts` public read must project out `_id`/`userId`; never spread a raw doc into props.
- OG route must use the Node runtime (MongoDB is not edge compatible), unlike `app/opengraph-image.tsx`.
- Verify no `middleware.ts` or `ProtectedRoute` wraps `/u/*` (none exists today).
- CV download is intentionally out of scope (no file stored); do not add `cvDownload`.
