# Signoff: notes-reports-download

Generated: 2026-12-28T10:34:26Z
Branch: feature/notes-reports-download at d8b2ec0 (base origin/main a88bfe0; local only, not pushed)

Covers the amended spec (no downloads feature flag). Replaces the signoff for the flagged version.

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ⚠ verification-only lines unticked | All implementation tasks are ticked. Three lines in `tasks.md` stay unticked: the two `tsc` / test / build lines (run in this review, all pass) and "Reviewer re-run" (this file). The manual print check in the original line is an owner follow-up under the amendment. |
| 2 Spec conformance | ✅ | No `downloads` flag read, `FF_DOWNLOADS` or `isDownloadsEnabled` remains outside `specs/`. |
| 3 Acceptance criteria | ✅ | Removed tests are only the flag-off and default-off cases listed in `test.md`. |
| 4 Safety and hygiene | ✅ | Session checked in every export route and print page. No new env vars. |
| 5 Jest | ✅ | 334 suites, 3867 tests. |
| 6 tsc and build | ✅ | Both exit 0. |

## Acceptance Criteria
- [x] AC1 (revised) always on for signed-in users — `app/components/DownloadButton.tsx`, `lib/export/guard.ts:53-65`, `app/reports/gate.ts:7-12`; tests `lib/export/__tests__/guard.test.ts`, `app/reports/__tests__/pages.test.tsx:90`, component tests with no downloads flag
- [x] AC2 signed out 401 / redirect — `lib/export/guard.ts:56`, `app/reports/gate.ts:11`; tests `guard.test.ts`, `pages.test.tsx:85`
- [x] AC3 note download — `app/audio-notes/page.tsx:500,568`; tests `app/audio-notes/__tests__/page.download.test.tsx`, `app/api/export/__tests__/routes.test.ts:70`
- [x] AC4 topic download — `app/topics/components/TopicReader.tsx:143,248`, `EditorPane.tsx:143`; tests `lib/export/__tests__/markdown.test.ts`, `TopicReader.test.tsx`, `EditorPane.test.tsx`, `routes.test.ts:82`
- [x] AC5 notes ZIP — `lib/export/paths.ts`, `app/api/export/notes/route.ts`; tests `paths.test.ts`, `routes.test.ts:100`
- [x] AC6 all-data ZIP — `lib/export/allData.ts`, `lib/export/data.ts`; test `routes.test.ts:112`
- [x] AC7 interview PDF — `app/mock-interview/MockInterviewApp.tsx:1264,1319`, `app/reports/interview/[id]/page.tsx`; tests `pages.test.tsx`, `app/mock-interview/__tests__/page.download.test.tsx`
- [x] AC8 learning plan — `app/reports/learning-plan/page.tsx`, `LearningPlanPanel.tsx:163`, `DownloadDataSection.tsx:46`; tests `pages.test.tsx:115`, `DownloadDataSection.test.tsx`
- [x] AC9 report card — `app/reports/report-card/page.tsx`, `DownloadDataSection.tsx:47`; tests `pages.test.tsx:123,130`, `DownloadDataSection.test.tsx`
- [x] AC10 print views — `app/reports/layout.tsx`, `styles/globals.css` (`@media print`), `RagChatGate.tsx`, `PrintButton.tsx`; test `PrintButton.test.tsx` (real print output not checked)
- [x] AC11 own data only — `lib/export/data.ts:107-135`; tests `data.test.ts`, `routes.test.ts:88`, `pages.test.tsx:111`
- [x] AC12 rate limits — `lib/export/guard.ts:58-64`; tests `guard.test.ts`, `DownloadButton.test.tsx`
- [x] AC13 inert files — `lib/export/markdown.ts`, `lib/export/paths.ts`; tests `safety.test.ts`, `paths.test.ts`
- [x] AC14 no silent partial export — `lib/export/guard.ts:66-72`; test `routes.test.ts:141,150`
- [x] AC15 (revised) docs and guards — no downloads entry in `FEATURE_FLAGS.md` or `lib/admin/flagMeta.ts`; `specs/changes/java-common-flag/roadmap.md:100-103`; guard tests pass

## Other checks
- Interview, learning plan and report card pages are still gated by their own flags. No committed test turns those flags off; checked with a temporary probe test (passed, then removed).
- `DownloadButton` `min-h-11 md:min-h-0`: acceptable. It is the touch-target pattern already used in `app/topics/components/`, and applies below `md` only.

## Known issues
Non-blocking:
- No committed test covers the flag-off case for `interview.enabled`, `interview.learningPlan` or `isReportCardEnabled()` on the print pages.
- `ReportLink` has no `min-h-11`, so it is shorter than `DownloadButton` on phones.

Owner follow-ups (the feature is live on merge, with no switch to turn it off):
- Check the three print views through a real print dialog, including Safari.
- On Vercel, download a ZIP over 4.5 MB and confirm it streams completely (a preview deployment can do this before merging).
