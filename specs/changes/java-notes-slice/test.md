# Test Plan: java-notes-slice

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Switch off by default, Mongo path untouched | with `JAVA_API_NOTES` unset/`"1"`/`"false"`, all five actions hit the mocked Mongo collection and `fetch` is never called | app/__tests__/note-actions.java.test.ts; lib/javaApi/__tests__/config.test.ts | mongodb, `@/lib/auth`, `fetch`, `next/cache`, `@/lib/rag/ingest` |
| 2 | Invalid config uses Mongo, one warning, independent of topics | switch true + bad URL/short secret gives null config and one `logger.warn`; topics on does not enable notes and vice versa | lib/javaApi/__tests__/config.test.ts | `@/lib/logger` |
| 3 | Not NEXT_PUBLIC, documented | FEATURE_FLAGS.md, QUICK_START.md, SKILL.md contain `JAVA_API_NOTES`; `lib/featureFlags.ts` does not; no `NEXT_PUBLIC_JAVA` anywhere | app/__tests__/note-actions.java.test.ts (docs block, modelled on `topics-docs.test.ts`) | fs |
| 4 | Java mode request and return shapes | each action sends bearer token (decode: `sub`=user id, HS256) to the right method/path/body and returns `{success,id}`, `Note[]` with `Date`s, `Note\|null`, `{success}` | app/__tests__/note-actions.java.test.ts; lib/javaApi/__tests__/notesClient.test.ts | `fetch`, auth |
| 5 | Java scopes every query by userId; cross-user denied | repository filters for find/findAll/update/delete include `userId` eq ObjectId(sub); other user's note id gives 404 from controller | backend/src/test/java/com/denotes/api/notes/MongoNoteRepositoryTest.java; NoteControllerTest.java | Mockito `MongoCollection`, `@MockitoBean NoteRepository` |
| 6 | Create document shape | inserted doc has exactly `title,content,summary,transcription,userId(ObjectId),createdAt,updatedAt`, `topicId` only when given, no `_class`; Next sends trimmed values and omits blank `topicId` | MongoNoteRepositoryTest.java; app/__tests__/note-actions.java.test.ts | Mockito, `fetch` |
| 7 | Update semantics | `$set` contains title, content, summary, topicId, updatedAt only; blank or absent `topicId` stores null; `transcription` in request is ignored; Next sends no transcription | MongoNoteRepositoryTest.java; NoteControllerTest.java; note-actions.java.test.ts | Mockito, `fetch` |
| 8 | List/get/delete | list sorted createdAt desc, DTO defaults `""` and omits null topicId; get 200/404; delete 204/404 | NoteControllerTest.java; MongoNoteRepositoryTest.java | Mockito |
| 9 | Blank title | Next returns `Title is required` for create/update without calling fetch (Java mode) and in Mongo mode; Java 400 `{error:"Title is required"}` for blank/whitespace/missing title | note-actions.java.test.ts; NoteControllerTest.java | `fetch`, Mockito |
| 10 | Read fallback | `getNotes`/`getNote` fall back to Mongo on fetch reject, 500, 401, 403, invalid JSON and on NotSent; `getNote` returns null on 400/404 without Mongo | note-actions.java.test.ts | `fetch`, mongodb |
| 11 | Write no-fallback | `createNote`/`updateNote`/`deleteNote` on timeout/network/5xx/401 return the generic error, Mongo collection never touched, `fetch` called exactly once, no revalidate/reindex; NotSent (invalid config at send time) uses Mongo | note-actions.java.test.ts | `fetch`, mongodb, `next/cache` |
| 12 | 404 / 400 mapping | update/delete 404 -> `Note not found`; 400 invalid id -> `Failed to update note` / `Failed to delete note` | note-actions.java.test.ts | `fetch` |
| 13 | Side effects in Next only after success | on 2xx `revalidatePath("/audio-notes")` and `scheduleUserContentReindex(userId)` called once each; on failure neither; Java sources contain no reindex/revalidate calls (grep test) | note-actions.java.test.ts; NoteControllerTest.java | `next/cache`, `@/lib/rag/ingest` |
| 14 | delete needs no extra data | `deleteNote` succeeds on a 204 with no body | note-actions.java.test.ts; NoteControllerTest.java | `fetch` |
| 15 | Auth | unauthenticated: `Unauthorized`/`[]`/`null` and no fetch; Java 401 empty body for missing, malformed, expired, wrong-aud, wrong-secret token, non-hex `sub` on every notes route | note-actions.java.test.ts; backend/src/test/java/com/denotes/api/security/JwtSecurityTest.java | `@/lib/auth`, `TestTokens` |
| 16 | Plumbing reused, topics unchanged | existing `TopicControllerTest`, `MongoTopicRepositoryTest`, `topicsClient.test.ts`, `topic-actions.java.test.ts` pass unmodified; notes classes reference shared helpers (no private `oid`/`iso` copies in `notes/`) | existing topic suites; a small source assertion in NoteControllerTest or a Jest file test | none |
| 17 | Server-only, UI untouched | no file under `app/components` or `app/audio-notes/page.tsx` imports `lib/javaApi`; (git diff check by reviewer) | note-actions.java.test.ts (fs scan) | fs |
| 18 | Test suites and build | `./gradlew test`, `npm test`, `npx tsc --noEmit`, `npm run build` pass | reviewer-run commands | none |
| 19 | No sensitive logging | after a request with a known note body, token and secret, captured log output contains none of them | backend/src/test/java/com/denotes/api/logging/LogRedactionTest.java (extend) | Logback appender |

## Notes
- Criterion 17 (no UI change) and the "pure refactor" half of 16 are verified by diff inspection by the reviewer; the automated checks above are guards, not proof.
- Criterion 18 is a command run, not a unit test.
- Jest files for server actions use `/** @jest-environment node */` like `topic-actions.java.test.ts`; use dummy secrets only, never real services.
- Rollout-order hazard (Next switched on before Java is deployed) is a deployment concern and is documented, not unit-testable.
