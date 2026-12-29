# Design: topic-name-trim-parity

## Approach
Java switches every trim and blank test in `TopicService` to the existing `JsWhitespace.trim`. Next gets one small module, `lib/topics/fields.ts`, that defines the canonical form of each field using the native `String.prototype.trim`; the Mongo writes, `topicFormInput` (what Java receives) and CV topic insertion all go through it. So Next sends Java already-canonical values and Java applying the same rule again changes nothing. This also keeps web users correct whichever of Next or Java is deployed first.

A vector file under `backend/src/test/resources/vectors/` is read by Jest and JUnit, following `public-names.json`.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| backend/src/test/resources/vectors/topic-text.json | add | Shared inputs and expected outputs |
| lib/topics/fields.ts | add | `canonicalTitle`, `canonicalDescription`, `canonicalSubjectId` |
| lib/topics/__tests__/fields.test.ts | add | Runs the vectors |
| app/actions.ts | modify | `topicFormInput`, `createTopic`, `updateTopic` |
| app/__tests__/topic-actions.trim.test.ts | add | Mongo and Java paths, Mongo and fetch mocked |
| lib/jobReady/cvTopicStore.ts | modify | `insertCvTopic` |
| lib/jobReady/__tests__/cvTopicStore.test.ts | modify | |
| backend/src/main/java/com/denotes/api/topics/TopicService.java | modify | `requireTitle`, `description`, subject handling, `nonBlank` |
| backend/src/test/java/com/denotes/api/topics/TopicControllerTest.java | modify | |
| backend/src/test/java/com/denotes/api/topics/TopicTextVectorsTest.java | add | Like `privacy/PublicNamesVectorsTest.java` |
| backend/README.md | modify | State the trim rule for topics |
| scripts/report-untrimmed-topics.js | add | Read-only |
| scripts/__tests__/report-untrimmed-topics.test.ts | add | |
| package.json | modify | `topics:untrimmed` |
| .claude/skills/denotes-project/SKILL.md | modify | List the script under Commands |

## Data Model
No change. Existing documents are not rewritten.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `createTopic`, `updateTopic` | yes (`getCurrentUserId`, unchanged) | unchanged | unchanged shapes and messages |
| `POST` / `PUT /api/v1/topics` | yes (unchanged) | unchanged | same statuses; which titles count as blank changes |

## TypeScript (`lib/topics/fields.ts`)
Not in the `"use server"` file. Each takes `unknown` and treats a non-string as `""`.
- `canonicalTitle(raw)`: `raw.trim()`.
- `canonicalDescription(raw)`: `sanitizeHtml(raw.trim()).trim()`.
- `canonicalSubjectId(raw)`: `raw.trim()`.

In `app/actions.ts`:
- `topicFormInput`: `title` = canonical title, `description` = canonical description, `subjectId` = `""` stays `""` (clear), otherwise the canonical value; a whitespace-only value is omitted from the request. Parent handling is unchanged.
- Mongo `createTopic` / `updateTopic`: use the same functions. The existing blank-title checks stay (they already use JS trim) and existing subject semantics stay.

`insertCvTopic`: compute `title` and `description = input.html.trim()` first, store those, and hash `description`. Do not sanitise here: CV HTML is built from escaped text and re-writing it is out of scope. An empty title returns `{ status: "skipped" }` without writing.

`lib/jobReady/feedbackStore.ts` is unchanged: it only appends a generated block to an existing description, and trimming there would interfere with its compare-and-swap on the previous value.

## Java (`TopicService`)
- `requireTitle`: `t = req == null || req.title() == null ? "" : JsWhitespace.trim(req.title())`; empty gives 400 "Title is required"; return `t`.
- `description`: `JsWhitespace.trim`, then the byte cap (order unchanged).
- Subject, create: `nonBlank` returns `JsWhitespace.trim(s)`, or null if that is empty.
- Subject, update: trim with `JsWhitespace.trim`; non-empty sets it; else `""` exactly sets null; else leave unchanged.
- Leave `parentId` as is.

## Vectors
`topic-text.json` has `title`, `description` and `subjectId` arrays of `{ "name", "in", "out" }`; write non-ASCII and control characters as `\u` escapes. Cover: each class of JS whitespace (ASCII, U+00A0, U+1680, U+2007, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF), U+001C, U+0001, U+0085, U+180E, U+200B, inner whitespace preserved, empty and whitespace-only.

Description vectors must be plain text or HTML the sanitiser leaves alone, and must not use control characters or U+0085: `sanitizeHtml` removes U+0085, which Java (no sanitiser) does not. Through the web app this cannot diverge because Java receives the sanitised value.

## Report script
`node scripts/report-untrimmed-topics.js [--user <userId>]`, following `scripts/report-oversize-notes.js` (reuse `loadDotEnvLocal`, `MONGODB_URI`, `find` with projection `{ userId: 1, title: 1, description: 1 }`, iterate the cursor). Export `findUntrimmedTopics(topics)` and `formatReport(report)`. Per topic list the field names that differ from `value.trim()`, plus `emptyTitle` when a string title trims to `""`. Ignore non-string values. Ids and field names only. Empty result: "No untrimmed topic text found."

The script checks trimming only, not sanitisation. Header comment: to fix a topic, open it and save; a title that trims to empty needs a new title.

## UI
None.

## Feature Flag / Env
None. This is a bug fix.
