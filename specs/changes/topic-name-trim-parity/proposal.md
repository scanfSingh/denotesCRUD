# Proposal: topic-name-trim-parity

## Problem Statement
The Next/Mongo path and the Java topics slice trim topic text with different rules, so the same input can be stored as different values, or be rejected on one side only.

- JS `String.prototype.trim()` strips the JS whitespace set (including U+00A0, U+2007, U+202F, U+3000, U+FEFF).
- Java `String.trim()` strips every char <= U+0020 and nothing above it.
- Java `String.isBlank()` uses `Character.isWhitespace`, a third set: it includes U+001C to U+001F and excludes U+00A0, U+2007, U+202F and U+FEFF.

With `JAVA_API_TOPICS` on, Next checks the title for blankness with the JS rule but sends the raw title, and Java stores its own trim of it.

## Fields today

| Field | Writer | Next/Mongo path | Java path (`TopicService`; input as Next sends it) | Visible difference |
| ----- | ------ | --------------- | -------------------------------------------------- | ------------------ |
| `title` | create, update | blank check `trim()`; stores `trim()` | Next checks `trim()`, sends raw; Java checks `isBlank()`, stores Java `trim()` | `"\u00a0Go\u00a0"`: Mongo `"Go"`, Java keeps the NBSPs. `"\u0001"`: Mongo stores it, Java stores `""`. `"\u001c"`: Mongo accepts, Java says "Title is required". Direct Java call with `"\u00a0"`: accepted and stored |
| `description` (HTML) | create, update | `sanitizeHtml(raw.trim())`; no trim after sanitising; no size cap | Next sends the same value; Java applies Java `trim()` again, then a 1 MiB UTF-8 cap | Sanitising can leave outer whitespace (`<p>a</p>\n<script>..</script>` gives `<p>a</p>\n`): Mongo keeps the newline, Java drops it. A direct Java call with NBSP padding keeps it |
| `subjectId` (id, client-supplied text) | create, update | ignored if `trim()` is empty (`""` clears on update); else stores `trim()` | Java `isBlank()` / `trim()` | `"\u00a0"`: Mongo ignores it, Java stores it |
| `parentTopicId` (id) | create, update | JS trim (`normalizeParentId`, PR #62) | `JsWhitespace.trim` (PR #62) | none |
| `title` | CV generation (`insertCvTopic`) | already JS-trimmed by `cleanText` in `lib/jobReady/cvPlanner.ts` | no Java path | none |
| `description` | CV generation, interview feedback append | generated HTML stored as built (`notesToHtml`, `upsertFeedbackBlock`); no trim | no Java path | none (generated HTML has no outer whitespace) |

There is no title length limit on either side.

## Canonical rule
"Whitespace" means the JavaScript `trim()` set on both sides, and trimming happens before any validation or length check.

- `title`: `trim(raw)`. Empty result: "Title is required".
- `description`: `trim(sanitizeHtml(trim(raw)))` in Next; `trim(raw)` in Java (Java does not sanitise). The size cap is checked on the trimmed value.
- `subjectId`: `trim(raw)`. Absent or blank on create: no subject. On update `""` clears; whitespace-only leaves it unchanged (as the Mongo path does today).

Internal whitespace is never changed.

## Duplicate-name checks
- Creating or renaming a topic has no duplicate-name check on either path, and there is no unique index on titles. None is added.
- "Add job-match gaps as topics" (`app/job-match-actions.ts`) skips gaps matching an existing title through `normalizeTopicKey` (JS trim, collapse, lowercase). It already tolerates padded stored titles, so its behaviour does not change.
- CV topics are de-duplicated by `cvKey`, not by the stored title. Unchanged.

## Goals
- The same input gives the same stored value, and the same accept/reject result, on both paths.
- A shared test-vector file pins TS and Java together.
- A read-only report lists topics whose stored text is not in canonical form.

## Non-Goals
- Repairing stored data (saving a topic in the app rewrites its title and description).
- Adding a description size cap to the Mongo path, or any title length limit.
- Sanitising HTML in Java.
- Subjects, tasks, notes and other Java slices.
- Collapsing internal whitespace, or removing invisible non-whitespace characters (U+200B, control chars outside the JS set).
- New flags or env vars.

## Acceptance Criteria
- [ ] AC1: Creating or editing a topic whose title has leading or trailing JS whitespace (for example NBSP, U+3000, U+FEFF) stores the trimmed title, with the Java topics area both off and on.
- [ ] AC2: A title made only of JS whitespace is rejected with "Title is required" by both paths, including a direct Java API call, and nothing is written.
- [ ] AC3: A title containing characters that are not JS whitespace (U+001C, U+0001, U+0085, U+200B) is kept as typed by both paths; Java never stores an empty title and does not reject what Next accepts.
- [ ] AC4: A description is stored with no leading or trailing JS whitespace on both paths, including whitespace left over after sanitising.
- [ ] AC5: Java's description size cap is applied to the trimmed value (padding does not push an otherwise valid description over the limit).
- [ ] AC6: A whitespace-only `subjectId` is treated the same by both paths (no subject on create, unchanged on update); `""` still clears on update; a padded id is stored trimmed.
- [ ] AC7: A CV-generated topic is stored with canonical title and description, and its `cvDescriptionHash` is the hash of the stored description, so it still counts as unedited.
- [ ] AC8: `npm run topics:untrimmed` lists, per user, the ids of topics whose stored title or description differs from its JS-trimmed form (flagging titles that trim to empty), prints no topic text, and writes nothing.
- [ ] AC9: Jest and JUnit both run the same vector file and pass.

## Background
PR #62 made parent-id trimming use the JS set on both sides: `normalizeParentId` in `lib/topics/parent.ts` and `JsWhitespace.trim` in `backend/src/main/java/com/denotes/api/common/JsWhitespace.java` (the helper predates that PR). The rest of `TopicService` still uses `trim()` and `isBlank()`.
