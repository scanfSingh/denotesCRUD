# denotes-api (Java backend)

Spring Boot 3.5 / Java 21 service. First slice of the move off Next.js server actions: the **topics** API.
Next.js is the only caller (server to server). It stays the public entry point.

## Run locally

Requires JDK 21. Set the environment (names only here; never commit values):

| Variable | Required | Notes |
| --- | --- | --- |
| `MONGODB_URI` | yes | Same Atlas URI as the web app. Must include the default database. `tlsAllowInvalidCertificates`, `tlsAllowInvalidHostnames`, `tlsInsecure`, `tls=false`, `ssl=false` are rejected; non-local `mongodb://` URIs need `tls=true` |
| `JAVA_API_SECRET` | yes | >= 32 bytes random, shared with Next.js. Not `AUTH_SECRET` |
| `JAVA_API_SECRET_PREVIOUS` | no | Also accepted while rotating |
| `JAVA_API_AUDIENCE` | no | default `denotes-java-api` |
| `JAVA_API_ISSUER` | no | default `denotes-web` |
| `PORT` | no | Optional; wins over `SERVER_PORT` (PaaS compatibility) |
| `SERVER_PORT` | no | Fallback when `PORT` is unset; default 8080 |
| `LOG_LEVEL` | no | default `INFO` |

```bash
cd backend
./gradlew bootRun     # run
./gradlew test        # unit tests (no Docker, network or real Mongo needed)
./gradlew bootJar     # build/libs/*.jar
```

The service fails to start if `MONGODB_URI` or `JAVA_API_SECRET` is missing or weak.

## Deploy on AWS

The service runs on AWS ECS Fargate behind an ALB, deployed by the GitHub Actions workflow `.github/workflows/deploy-java-api.yml` using the CDK stack in `infra/`. The owner's one-time setup (OIDC role, bootstrap, secrets, DNS, Atlas allowlist) is the ordered runbook in [`infra/README.md`](../infra/README.md). No values are stored in git.

Health checks use `/actuator/health/liveness` (no Mongo ping, so an Atlas blip does not restart the service); call `/actuator/health/readiness` once after the first deploy to confirm Mongo is reachable.

Vercel env vars (server-only): `JAVA_API_URL=https://api.denotes.co.in`, the same `JAVA_API_SECRET`, optionally `JAVA_API_TIMEOUT_MS`. Once the deployed Java build serves every area, set `JAVA_API_ENABLED=true` and redeploy (or enable areas one at a time with `JAVA_API_TOPICS` / `JAVA_API_NOTES` / `JAVA_API_DAILY_PRACTICE` / `JAVA_API_SUBJECTS` / `JAVA_API_TASKS` / `JAVA_API_TOPIC_LINKS`). Java never reads these switches; they exist only on Vercel.

Rollback: set the affected area to `false` (e.g. `JAVA_API_NOTES=false`) or unset `JAVA_API_ENABLED`, and/or unset the area switches on Vercel and redeploy. Data is shared, nothing to migrate.

Rotation: store the new value in the `denotes/api/java-api-secret` Secrets Manager secret. While rotating, `JAVA_API_SECRET_PREVIOUS` must also be supplied to the service (add it to the task definition temporarily) until Vercel has the new value.

## Token format

`Authorization: Bearer <JWT>`, HS256 only, signed with `JAVA_API_SECRET`.
Claims: `iss=denotes-web`, `aud=denotes-java-api`, `sub=<24-hex user id>`, `iat`, `exp` (= iat + 60 s), `jti`.
`exp`, `aud`, `iss`, `sub` are required; clock skew 5 s. Any invalid token gets `401` with `WWW-Authenticate: Bearer` and no body.
Replay within the 60 s lifetime is accepted in this slice.

Rotation: set the new value as `JAVA_API_SECRET` and the old one as `JAVA_API_SECRET_PREVIOUS`, switch Next.js to the new value, then remove the previous one.

## API contract

All routes except health require the token; every query is scoped by `userId = sub`.

| Route | Input | Output |
| --- | --- | --- |
| `GET /actuator/health/liveness` | | `{"status":"UP"}` |
| `GET /actuator/health/readiness` | | `{"status":"UP"\|"DOWN"}` (Mongo ping), no details |
| `POST /api/v1/topics` | `{title, description?, parentTopicId?, subjectId?}` | 201 `{id}`; 400 `{error}` |
| `GET /api/v1/topics` | | 200 `Topic[]`, newest first |
| `GET /api/v1/topics/{id}` | | 200 `Topic`; 404 |
| `PUT /api/v1/topics/{id}` | same body; absent = unchanged, `""` = clear (parent/subject) | 204; 400 (including `A topic cannot be its own parent` and `A topic cannot be moved under one of its subtopics`); 404 |
| `DELETE /api/v1/topics/{id}` | | 200 `{source?, cvKey?}`; 404 |
| `POST /api/v1/notes` | `{title, content?, summary?, transcription?, topicId?}` (Next sends trimmed values) | 201 `{id}`; 400 `{error}` |
| `GET /api/v1/notes` | | 200 `Note[]`, newest first (`content/summary/transcription` default `""`, `topicId` omitted when null) |
| `GET /api/v1/notes/{id}` | | 200 `Note`; 400 invalid id; 404 |
| `PUT /api/v1/notes/{id}` | `{title, content?, summary?, topicId?}`; blank or absent `topicId` clears it; `transcription` ignored | 204; 400; 404 |
| `DELETE /api/v1/notes/{id}` | | 204; 400; 404 |
| `POST /api/v1/daily-practice/days/{day}/open` | path `day` (IST `YYYY-MM-DD`, within 2 days of Java's IST today) | 200 `{day:{day,topic,question,status,score?,feedback?}, streak:{current,best,lastDay}\|null}`; 400 `{error:"Invalid day"}` |
| `GET /api/v1/daily-practice/days/{day}` | | 200 same body; 404 `{error:"Day not found"}`; 400 |
| `POST /api/v1/daily-practice/days/{day}/complete` | `{answer, score, feedback}` (answer 20..2000 UTF-16 units, not trimmed; score integer 1..10; feedback at most 600) | 200 `{day, streak, won}`; 404 `{error:"Day not found"}`; 400 `{error:"Invalid day"\|"Invalid answer"\|"Invalid score"\|"Invalid feedback"}` |
| `POST /api/v1/subjects` | `{title, description, color}` (Next sends trimmed values and the default color) | 201 `{id}`; 400 `Title is required` / `Subject is too large` |
| `GET /api/v1/subjects` | | 200 `Subject[]`, sorted by `title` ascending by MongoDB (binary order, no collation) |
| `GET /api/v1/subjects/{id}` | | 200 `Subject`; 400 `Invalid id`; 404 |
| `PUT /api/v1/subjects/{id}` | `{title, description, color}` | 204; 400; 404 |
| `DELETE /api/v1/subjects/{id}` | | 204; unsets `subjectId` (raw string) on the caller's topics first, then deletes; 404; 400 `Invalid id` (after the unset) |
| `POST /api/v1/tasks` | `{title, description, assignedTo?, deadlineMs?}` (`deadlineMs` is epoch ms computed by Next, 0 for an unparsable date) | 201 `{id, notify?}`; 400; 422 assignee is not an accepted friend |
| `GET /api/v1/tasks` | | 200 `Task[]` where the caller is `userId`, `createdBy` or `assignedTo`, `createdAt` descending; missing names are backfilled from `users` |
| `PUT /api/v1/tasks/{id}` | `{title, description, completed, assignedTo?, deadlineMs?}` (absent assignee or deadline clears it) | 200 `{notify?}`; 400; 404; 409 permission denied; 422 |
| `PUT /api/v1/tasks/{id}/completed` | `{completed}` (target value) | 204; 404; 409 |
| `DELETE /api/v1/tasks/{id}` | | 204; 404; 409 (only `userId`/`createdBy` may delete) |
| `POST /api/v1/topic-links` | `{topicId, linkedTopicId}` | 204; 400 `Invalid id`; 400 `A topic cannot be linked to itself`; 404 `Topic not found` |
| `DELETE /api/v1/topic-links/{topicId}/{linkedTopicId}` | | 204; 400 `Invalid id` |

Errors are `{"error": "..."}`. Descriptions are stored as sent (max 1 MiB): Next.js sanitizes HTML before calling. Do not expose this service to other clients until a Java sanitizer exists.

## Notes

- Notes API: collection `notes`, text fields max 1 MiB each, stored exactly as received (Next does the JS `trim()`; no sanitization, same as the Mongo path). Deploy order: ship this build before setting `JAVA_API_NOTES=true` on Vercel, otherwise note writes fail with the generic error (reads fall back to Mongo).
- Core data API (subjects, tasks, topic links): collections `subjects`, `tasks`, `topics` (read/write) and `users`, `friendRequests` (read-only). 403 is never used (the Next client treats it as "Java unavailable"): permission denied is 409 and "assignee not a friend" is 422, and Next maps status plus action to the existing messages. Update/delete/toggle first run a scoped query; only on a miss a projection-only `_id` lookup separates 404 from 409, and the write filter repeats the scope. `notify` (assignee email, display name, actor name) is returned only when Next must send the assignment email; Java never logs it. Display names use a port of `publicDisplayName` pinned by `src/test/resources/vectors/public-names.json` (generated from `lib/privacy/*`, asserted by Jest and `PublicNamesVectorsTest`; do not hand-edit). Task and subject text is stored as received (1 MiB per field). Deploy order: ship this build before setting `JAVA_API_SUBJECTS` / `JAVA_API_TASKS` / `JAVA_API_TOPIC_LINKS` (or the master) on Vercel; if Next goes first, reads fall back to Mongo but writes fail with the generic error.
- Daily practice API: collections `dailyPractice` and `dailyPracticeStreaks` (read/write), `topics` and `interviewSessions` (read-only, always scoped by user). `open` assigns the day with one `$setOnInsert` upsert on the unique `{userId, day}` key (Next ensures that index; duplicate-key falls back to a read) and is idempotent; `complete` takes an already-scored answer (Java never calls an LLM), does the atomic `assigned -> completed` transition and only the winner updates the streak. Answers, feedback and questions are never logged. Deploy order: ship this build before setting `JAVA_API_DAILY_PRACTICE=true` on Vercel.
- Topic text: `title`, `description` and `subjectId` are trimmed with the JavaScript `trim()` set (`JsWhitespace`), the same as `lib/topics/fields.ts`, before the blank check and the description cap. Java does not sanitise HTML (Next does). Vectors: `src/test/resources/vectors/topic-text.json` (Jest and `TopicTextVectorsTest`). `npm run topics:untrimmed` in the repo root lists stored topics not yet in this form.
- Topic parent: a 24-hex `parentTopicId` is stored trimmed and lowercased. The self-parent and subtopic checks run only when an update changes the parent, so topics already in a loop can still be edited (`npm run topics:parent-cycles` in the repo root lists them). Messages match `lib/topics/parent.ts`. Deploy order: with `JAVA_API_TOPICS` on, ship this build before the Next.js change, which now sends the topic's own id through; an older build ignores only an exact self id, stores a case-variant or padded one and accepts a descendant parent.
- Shared vectors: `src/test/resources/vectors/daily-practice.json` was generated once from `lib/dailyPractice/{questions,istDay,streak}.ts` and is asserted by both Jest (`lib/dailyPractice/__tests__/vectors.test.ts`) and JUnit (`QuestionPickerVectorsTest`, `StreaksAndDaysVectorsTest`). The question picker, IST day and streak rules must be changed in TypeScript and Java together, then the vectors regenerated from the TypeScript side; do not hand-edit the JSON.
- Same Atlas database and `topics` collection as the web app, same document shape, no migration.
- `deleteTopic` parity quirk: the `$unset` of `parentTopicId` matches an ObjectId while stored values are strings, so it is a no-op (same as the Next.js code). Pinned by a test; fix separately.
- No indexes are created here; the Next.js app still creates them.
- Logs are JSON on stdout. Request lines contain method, route pattern, status, duration, user id and jti only.
