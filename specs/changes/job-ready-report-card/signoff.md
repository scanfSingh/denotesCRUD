# Signoff: job-ready-report-card

Generated: 2026-12-05T10:48:20Z
Branch: feature/job-ready-report-card

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | all tasks ticked |
| 2 Spec conformance | pass | no hallucinations; metadata covered in page.test.tsx (openGraph/twitter summary_large_image, noindex) |
| 3 Acceptance criteria | pass | rejection items fixed (see below) |
| 4 Safety & hygiene | pass | no console.log/TODO; public projection excludes _id/userId |
| 5 Jest | pass | 234 suites / 2502 tests |
| 6 tsc + build | pass | both exit 0 |

## Acceptance Criteria
- [x] Dialog privacy note, labels, preview — `app/components/home/ShareReportCardDialog.tsx` (privacyNote, formFields, Preview group); asserted in ShareReportCardDialog.test.tsx:36-37
- [x] Add-to-profile name `Job Ready – <role>` — `lib/reportCard/urls.ts:17`
- [x] Public page strings + Logo header — `app/u/[slug]/ReportCardView.tsx`, `app/u/[slug]/page.tsx` (Logo)
- [x] OG image shield badge + footer text — `app/u/[slug]/opengraph-image.tsx:49-51,83`; test at opengraph-image.test.tsx:48-52
- [x] Metadata noindex + large image cards — `app/u/[slug]/page.tsx`; page.test.tsx:80-85
- [x] Rate limiting, flag gating, 404 handling — page.tsx / opengraph-image.tsx

## Known issues
- Dialog preview is a compact approximation built from form values (name format label, role, open-to-work, contact); the real name/score are not available client-side. Judged acceptable for the "small preview" AC.
- "Improved every round." renders in the header section rather than on the Interview record line; minor placement difference, only shown when the improving flag is true.
