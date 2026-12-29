# Tasks: report-card-flag-source

## Implementation Checklist
- [x] In `lib/reportCard/enabled.ts`, make `isReportCardEnabled` async using `resolvedFlags()` and add `isPublicReportCardEnabled`
- [x] Await the gate in the three actions in `app/report-card-actions.ts`
- [x] Await the gate in `app/reports/report-card/page.tsx`
- [x] Use `isPublicReportCardEnabled` in `app/u/[slug]/page.tsx` (metadata and page)
- [x] Use `isPublicReportCardEnabled` in `app/u/[slug]/opengraph-image.tsx`
- [x] Update the report card entry in `FEATURE_FLAGS.md`
- [x] Update and extend the tests listed in `test.md`

## Notes
- Every call must be awaited: a forgotten `await` makes `!isReportCardEnabled()` always false, leaving the gate open. Each call site needs an off-state test.
- Do not import `lib/reportCard/enabled.ts` from a client component (it reaches MongoDB).
