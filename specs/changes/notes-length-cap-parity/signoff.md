# Signoff: notes-length-cap-parity

Generated: 2026-12-29T13:28:01Z
Branch: fix/notes-length-cap-parity (reviewed at d3a993e, against origin/main)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | Pass | 10/10 ticked |
| 2 Spec conformance | Pass | Diff matches design.md Impacted Files; `createNote` and `updateNote` are the only note-text writers (`cvTopicStore` only detaches or deletes) |
| 3 Acceptance criteria | Pass | See below; no existing tests removed or weakened |
| 4 Safety and hygiene | Pass | Session checks unchanged and run first; report is a projected `find` only; no new env vars or secrets |
| 5 Jest | Pass | 351 suites, 4090 tests |
| 6 Type-check and build | Pass | `tsc --noEmit` and `npm run build` exit 0 |
| Backend | Pass | `./gradlew test --rerun-tasks`: 220 tests, 0 failures, 0 skipped |

## Acceptance Criteria
- [x] 1. Mongo create rejects an over-limit field with no side effects: `app/actions.ts:2085`; test `app/__tests__/note-actions.size.test.ts`
- [x] 2. Mongo update rejects and leaves the note unchanged: `app/actions.ts:2253`; same test file
- [x] 3. Exactly 1,048,576 bytes passes; bytes, after trim: `lib/notes/limits.ts:19`, `app/actions.ts:2059`; action, helper and `NoteControllerTest` tests
- [x] 4. Blank title still reports `Title is required`: `app/actions.ts:2085`, `app/actions.ts:2253`
- [x] 5. Java mode, with and without calling Java: `app/actions.ts:2105`, `app/actions.ts:2274`
- [x] 6. Edit too large shows the message and keeps the text: `app/audio-notes/page.tsx:211`; test `page.note-size.test.tsx`, and checked live
- [x] 7. Oversized transcription is rejected, not truncated: `app/audio-notes/page.tsx:167`; same test file
- [x] 8. Thrown `updateNote` shows "Failed to update note": `app/audio-notes/page.tsx:228`; same test file
- [x] 9. Read-only report, ids only: `scripts/report-oversize-notes.js`; its test
- [x] 10. TS, script and Java agree: `lib/__tests__/noteLimits.test.ts`

## Live check of the 1 MB server-action limit
Production build, `next start`, minted session, in-memory Mongo stub, logging proxy.
- Page limit (title + content + summary = 1,044,480 bytes): request body 1,045,028 bytes, saved.
- One byte over in the UI: `Note is too large`, no request sent, text kept.
- Multipart overhead of a real update: 548 bytes, within the 4,096 margin.
- Replayed request of exactly 1,048,576 bytes: saved. 1,048,577: Next refuses it ("Body exceeded 1 MB limit", statusCode 413, HTTP 500) and the action does not run.
- Newline-heavy and multibyte saves just under the page limit: succeeded.

## Known issues
- The page limit is about 3.5 KB stricter than Next's (by design).
- The recorder (`createNote`) request was not exercised live; it is covered by unit tests.
