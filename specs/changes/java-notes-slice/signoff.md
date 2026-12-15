# Signoff: java-notes-slice

Generated: 2026-12-15T06:04:24Z
Branch: feature/java-notes-slice

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | 16/16 ticked |
| 2 Spec conformance | pass | Diff reviewed against 1ffb819 (local main is stale); all files in design scope |
| 3 Acceptance criteria | pass | See below; existing tests only extended, none removed/skipped |
| 4 Safety and hygiene | pass | Session checked before Java call; JWT required on Java; no secrets, build output or console.log committed |
| 5 Jest | pass | 298 suites, 3019 tests |
| 6 tsc and build | pass | tsc exit 0, npm run build ok; backend ./gradlew clean build successful (daemon stopped) |

## Acceptance Criteria
- [x] Switch off means unchanged, no fetch: `lib/javaApi/config.ts:29-32`, `app/actions.ts` Java branches guarded by isJavaNotesEnabled
- [x] Invalid config falls back with one warning, independent from topics — `config.ts:33-39`, config.test.ts
- [x] Server-only, documented by name — FEATURE_FLAGS.md:150, QUICK_START.md:95, SKILL.md, not in featureFlags.ts
- [x] Bearer HS256 token and return shapes — `lib/javaApi/notesClient.ts`, note-actions.java.test.ts
- [x] Every Java query scoped by userId (get/update/delete too) — `MongoNoteRepository.java:50-70`, MongoNoteRepositoryTest
- [x] Create document shape, topicId only if non-blank, no _class — `MongoNoteRepository.java:33-43`
- [x] Update sets title/content/summary/topicId(null)/updatedAt, never transcription — `MongoNoteRepository.java:56-65`; 404 "Note not found" in NoteService
- [x] List sorted createdAt desc; delete owner-only — `MongoNoteRepository.java:46,69`
- [x] Blank title in Next and Java 400 — `app/actions.ts` create/update, `NoteService.requireTitle`
- [x] Reads fall back; getNote null on 400/404 — `app/actions.ts` getNotes/getNote, `notesClient.ts javaGetNote`
- [x] Writes never fall back after send; only JavaApiNotSent falls through — `app/actions.ts` create/update/delete catch blocks
- [x] 404 to "Note not found"; 400 to generic — update/delete branches
- [x] revalidatePath and reindex only after Java success, Java never calls them
- [x] Unauthenticated short-circuit before Java; Java 401 matrix in JwtSecurityTest
- [x] Shared Ids refactor (`common/Ids.java`), topic tests unchanged and green
- [x] JUnit and Jest coverage; log redaction test `LogRedactionTest.noteBodyIsNotLogged`

## Known issues
None. Note content is not sanitized in Next today (pre-existing, preserved on purpose per proposal). Local `main` is behind origin; the review diff used merge base 1ffb819.
