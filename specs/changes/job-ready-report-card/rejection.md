# Rejection: job-ready-report-card

Failed gates: 2 (spec conformance), 3 (acceptance criteria). Passed: 1, 4, 5 (jest 234 suites / 2502 tests). Gate 6 (tsc/build) skipped because earlier gates failed.

Developer-note checks: no middleware.ts and no ProtectedRoute under app/u (OK, page is public); indexes.test.ts narrowing is justified (it asserted no `unique` anywhere, which now conflicts with the new reportCards unique indexes; the new test covers them); `shareControl` prop on ReadinessSummary and lazy action import are acceptable; no email/userId/answers exposed (public projection excludes _id/userId).

## Gate 3: acceptance criteria not met (copy/content differs from proposal.md)

1. Dialog (`app/components/home/ShareReportCardDialog.tsx`)
   - Privacy note must read exactly: "Anyone with the link can see this card. Your email and interview answers are never shown. You can stop sharing any time." Currently line ~178 has different text, and the required string appears nowhere in app/.
   - Labels must match: checkbox "Show Open to work to recruiters" (currently `Show "Open to work"`), "Location & availability" (currently "Location or note (optional)"), "LinkedIn profile (for Contact)" (currently "LinkedIn profile link (optional)"). Name options are fine.
   - A small preview is required in the dialog; none exists. Render `ReportCardView`-style preview (or a compact equivalent) from the current form values.
   - Add the matching assertions to `ShareReportCardDialog.test.tsx` (privacy note text, labels, preview).
2. Add to LinkedIn URL (`lib/reportCard/urls.ts` linkedInAddToProfileUrl): name must be `Job Ready %E2%80%93 <role>` (i.e. `encodeURIComponent("Job Ready – " + role)`); currently `Job ready: <role>`. Update `urls.test.ts`.
3. Public page (`app/u/[slug]/ReportCardView.tsx`, `page.tsx`) text per proposal:
   - Header: logo + profile URL (currently plain text "denotes"; use `lib/brand/logo` mark).
   - Line "<Role>, ready for <difficulty> roles" (currently "{role} · {difficulty}", line ~39).
   - Badge "Job ready / Verified - <date>" (currently "Verified job ready · date"); acceptable only if it contains the "Job ready" label and "Verified - <date>".
   - "Open to work - <location & availability>" (currently "Open to work: ...").
   - Big "<score> / 10 interview score" (currently omits "interview score", line ~46).
   - Button "Contact <first name> on LinkedIn" (currently "Contact on LinkedIn", line ~65); derive first name from displayName.
   - Section heading "Skills proven in interviews" (currently "Skills", line ~76) with level chips and legend.
   - Link text "Preparing for interviews? Try denotes free" (currently only "Try denotes free").
   - Update `page.test.tsx` (it currently asserts "Contact on LinkedIn" at line 40) to assert the new strings.
4. OG image (`app/u/[slug]/opengraph-image.tsx`): missing the footer text "denotes - tap to see the full report"; badge is a circle, spec says shield badge. Add the text (and shield shape). Add assertions in `opengraph-image.test.tsx`.

## Gate 2: test plan deviation
- `test.md` row 12 lists `app/u/[slug]/__tests__/metadata.test.ts`; metadata is covered inside `page.test.tsx` (acceptable) but confirm it asserts openGraph + twitter `summary_large_image` image URLs ending `/u/<slug>/opengraph-image` and noindex/nofollow.
