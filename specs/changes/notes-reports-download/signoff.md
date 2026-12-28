# Signoff: notes-reports-download

Generated: 2026-12-28T17:54:00Z
Branch: feature/notes-reports-download at e2859ec (base origin/main a88bfe0; pushed, PR #60)

Covers the whole feature: the original spec, the no-flag amendment and the PDF amendment (AC16 to AC23). Replaces the earlier signoff.

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ⚠ verification-only lines unticked | All implementation tasks are ticked. Unticked in `tasks.md`: the three `tsc` / test / build lines (run in this review, all pass) and the two "Reviewer re-run" lines (this file). The manual print check in the first of them is an owner follow-up. |
| 2 Spec conformance | ✅ | Changes match the amendment's Impacted Files. No new dependency, action or route handler. |
| 3 Acceptance criteria | ✅ | Existing tests changed only for the "Download .md" label and the second button. |
| 4 Safety and hygiene | ✅ | Both new pages check the session and filter by `{_id, userId}`. No new env vars or raw HTML sinks. |
| 5 Jest | ✅ | 336 suites, 3932 tests, including `noRawHtmlSinks.test.ts` (unchanged). |
| 6 tsc and build | ✅ | Both exit 0. |

## Acceptance Criteria
- [x] AC1 (revised) always on for signed-in users: `lib/export/guard.ts`, `app/reports/gate.ts:7-12`; tests `guard.test.ts`, `pages.test.tsx`
- [x] AC2 signed out 401 / redirect: `lib/export/guard.ts`, `app/reports/gate.ts:11`; tests `guard.test.ts`, `pages.test.tsx`
- [x] AC3 note download: `app/audio-notes/page.tsx:501-507,571-572`; tests `page.download.test.tsx`, `routes.test.ts`
- [x] AC4 topic download: `TopicReader.tsx:144,250`, `EditorPane.tsx:146`; tests `markdown.test.ts`, `TopicReader.test.tsx`, `EditorPane.test.tsx`
- [x] AC5 notes ZIP: `lib/export/paths.ts`, `app/api/export/notes/route.ts`; tests `paths.test.ts`, `routes.test.ts`
- [x] AC6 all-data ZIP: `lib/export/allData.ts`, `lib/export/data.ts`; test `routes.test.ts`
- [x] AC7 interview PDF: `app/reports/interview/[id]/page.tsx`; tests `pages.test.tsx`, `app/mock-interview/__tests__/page.download.test.tsx`
- [x] AC8 learning plan: `app/reports/learning-plan/page.tsx`; tests `pages.test.tsx`, `DownloadDataSection.test.tsx`
- [x] AC9 report card: `app/reports/report-card/page.tsx`; tests `pages.test.tsx`, `DownloadDataSection.test.tsx`
- [x] AC10 print views: `app/reports/layout.tsx`, `styles/globals.css`, `RagChatGate.tsx`, `PrintButton.tsx`; test `PrintButton.test.tsx`
- [x] AC11 own data only: `lib/export/data.ts:107-135`; tests `data.test.ts`, `routes.test.ts`, `noteTopic.test.tsx`
- [x] AC12 rate limits: `lib/export/guard.ts`; tests `guard.test.ts`, `DownloadButton.test.tsx`
- [x] AC13 inert files: `lib/export/markdown.ts`, `lib/export/paths.ts`; tests `safety.test.ts`, `paths.test.ts`
- [x] AC14 no silent partial export: `lib/export/guard.ts`; test `routes.test.ts`
- [x] AC15 (revised) docs and guards: no downloads flag entry; roadmap and flag guard tests pass
- [x] AC16 PDF link beside each download: `audio-notes/page.tsx:507,572`, `TopicReader.tsx:145,251`, `EditorPane.tsx:147`, `ReportLink.tsx:21`; tests `page.download.test.tsx`, `TopicReader.test.tsx`, `EditorPane.test.tsx`, `ReportLink.test.tsx`
- [x] AC17 "Download .md" and short phone labels: `DownloadButton.tsx:17-25,77-85`, `ReportLink.tsx:20,27`; same tests
- [x] AC18 note view: `app/reports/note/[id]/page.tsx:25-48`; test `noteTopic.test.tsx` "note print view"
- [x] AC19 topic view: `app/reports/topic/[id]/page.tsx:25-40`, `SafeHtml.tsx`; test `noteTopic.test.tsx` "topic print view" (with the XSS corpus)
- [x] AC20 redirect and 404: `gate.ts:11`, `note/[id]/page.tsx:13`, `topic/[id]/page.tsx:15`, `data.ts:116-135`; test `noteTopic.test.tsx` "view access"
- [x] AC21 print behaviour: `ReportShell.tsx`, `globals.css` `.report-rich-text`, `generateMetadata` in both pages; test `noteTopic.test.tsx`; also checked in headless Chromium (below)
- [x] AC22 no combined PDF: none added; tests `page.download.test.tsx`, `DownloadDataSection.test.tsx`
- [x] AC23 read failure: no catch in either page; test `noteTopic.test.tsx` "throws rather than rendering"

## Manual check: production build, headless Chromium, minted session, stand-in Mongo
- Signed out: 307 to `/login`. Another user's id, missing, malformed and operator-style ids: 404 with no foreign content. Failed read: 500.
- Light, dark and mono themes: white background and dark text on screen and in print; the `.report-rich-text` rules apply on screen.
- Long code lines, a long link, a long word and a 2400 px image stay within the page. No buttons or chat widget under print media. The Print button calls `window.print`.

## Other checks
- The cheerio mapping to the slim CJS build is confined to `noteTopic.test.tsx`. Production uses cheerio only in `lib/export/markdown.ts` and `lib/rag/loader.ts`, which keep their own tests on the normal build. Acceptable.

## Known issues
Non-blocking:
- Phone widths, Audio Notes list: the row's buttons now stack in a column, so rows are taller. At 320 px they overhang the card edge by about 28 px but stay on screen.
- Audio Notes list: a title or body with a very long unbroken word widens the row and pushes the buttons off screen. The text column has no `min-w-0` (the row layout predates this change).
- No committed test covers the flag-off case for the interview, learning plan and report card print pages.
- The Vercel `denotes-crud` status on e2859ec was still pending at review time (`denotesdev` passed).

Owner follow-ups (live on merge, no switch to turn it off):
- Check the print views through a real print dialog, including Safari.
- On Vercel, download a ZIP over 4.5 MB and confirm it streams completely.
