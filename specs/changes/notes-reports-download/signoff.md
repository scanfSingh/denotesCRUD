# Signoff: notes-reports-download

Generated: 2026-12-28T10:26:00Z
Branch: feature/notes-reports-download at a252702 (base origin/main a88bfe0; local only, not pushed)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ⚠ env-blocked | Tasks 1-28 ticked. Task 29 stays unticked: its `tsc`, `npm test` and `npm run build` parts were run here and pass; the manual print check (Safari and a real print dialog) was not performed. |
| 2 Spec conformance | ✅ | Tests named in `test.md` are consolidated into `routes.test.ts` and `app/reports/__tests__/pages.test.tsx`. |
| 3 Acceptance criteria | ✅ | AC13 re-checked with markdown-it (HTML and linkify on, link validation off): 100,305 rendered documents, 0 violations. |
| 4 Safety and hygiene | ✅ | Session checked in every export route and print page. Only new env var `NEXT_PUBLIC_FF_DOWNLOADS`, documented. |
| 5 Jest | ✅ | 334 suites, 3873 tests. |
| 6 tsc and build | ✅ | Both exit 0. |

## Acceptance Criteria
- [x] AC1 flag off by default — `lib/featureFlags.ts:199`, `lib/export/guard.ts:55`, `app/reports/gate.ts:9`; tests `lib/export/__tests__/guard.test.ts:29`, `app/reports/__tests__/pages.test.tsx:86`
- [x] AC2 signed out 401 / redirect — `lib/export/guard.ts:56-58`, `app/reports/gate.ts:10-12`; tests `guard.test.ts:44`, `pages.test.tsx:91`
- [x] AC3 note download — `app/audio-notes/page.tsx:500,568`; tests `app/audio-notes/__tests__/page.download.test.tsx:25`, `app/api/export/__tests__/routes.test.ts:71`
- [x] AC4 topic download — `app/topics/components/TopicReader.tsx:143,248`, `EditorPane.tsx:143` (shared topics use `SharedTopicReader`, which has no button); tests `lib/export/__tests__/markdown.test.ts:42`, `TopicReader.test.tsx:230`, `routes.test.ts:89`
- [x] AC5 notes ZIP — `lib/export/paths.ts:103`, `app/api/export/notes/route.ts:9`; tests `paths.test.ts:48`, `routes.test.ts:101`
- [x] AC6 all-data ZIP — `lib/export/allData.ts:8`, `lib/export/data.ts:180`; test `routes.test.ts:113`
- [x] AC7 interview PDF — `app/mock-interview/MockInterviewApp.tsx:1264,1319`, `app/reports/interview/[id]/page.tsx:34`; tests `pages.test.tsx:96`, `app/mock-interview/__tests__/page.download.test.tsx:42,55`
- [x] AC8 learning plan — `app/reports/learning-plan/page.tsx:9`, `LearningPlanPanel.tsx:163`, `DownloadDataSection.tsx:50`; tests `pages.test.tsx:117`, `DownloadDataSection.test.tsx:21,29`
- [x] AC9 report card — `app/reports/report-card/page.tsx:10`, `DownloadDataSection.tsx:51`; tests `pages.test.tsx:125,132`, `DownloadDataSection.test.tsx:21,29`
- [x] AC10 print views — `app/reports/layout.tsx:11`, `styles/globals.css` (`@media print`), `RagChatGate.tsx:15`, `PrintButton.tsx:8`; test `PrintButton.test.tsx:4` (real print output not checked, see below)
- [x] AC11 own data only — `lib/export/data.ts:107-133`; tests `data.test.ts:11,20`, `routes.test.ts:89`
- [x] AC12 rate limits — `lib/export/guard.ts:60-66`; tests `guard.test.ts:50,55`, `DownloadButton.test.tsx:47`
- [x] AC13 inert files — `lib/export/markdown.ts:26,52,63,248`, `lib/export/paths.ts:14`; tests `lib/export/__tests__/safety.test.ts`, `paths.test.ts:4`
- [x] AC14 no silent partial export — `lib/export/guard.ts:68-74`; test `routes.test.ts:142,151`
- [x] AC15 docs and guards — `FEATURE_FLAGS.md:127`, `lib/admin/flagMeta.ts:106`, `specs/changes/java-common-flag/roadmap.md:100-103`; flagMeta and roadmap guard tests pass

## Known issues
- Print appearance has not been checked in Safari or through a real print dialog (page breaks, fonts, absence of navigation on paper). The flag is off by default: do this check before turning `downloads.enabled` on.
- ZIP streaming beyond Vercel's response limit can only be confirmed on a preview deployment with a large account.
