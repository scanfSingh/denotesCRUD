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
| `SERVER_PORT` | no | default 8080 |
| `LOG_LEVEL` | no | default `INFO` |

```bash
cd backend
./gradlew bootRun     # run
./gradlew test        # unit tests (no Docker, network or real Mongo needed)
./gradlew bootJar     # build/libs/*.jar
```

The service fails to start if `MONGODB_URI` or `JAVA_API_SECRET` is missing or weak.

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
| `PUT /api/v1/topics/{id}` | same body; absent = unchanged, `""` = clear (parent/subject) | 204; 400; 404 |
| `DELETE /api/v1/topics/{id}` | | 200 `{source?, cvKey?}`; 404 |
| `POST /api/v1/notes` | `{title, content?, summary?, transcription?, topicId?}` (Next sends trimmed values) | 201 `{id}`; 400 `{error}` |
| `GET /api/v1/notes` | | 200 `Note[]`, newest first (`content/summary/transcription` default `""`, `topicId` omitted when null) |
| `GET /api/v1/notes/{id}` | | 200 `Note`; 400 invalid id; 404 |
| `PUT /api/v1/notes/{id}` | `{title, content?, summary?, topicId?}`; blank or absent `topicId` clears it; `transcription` ignored | 204; 400; 404 |
| `DELETE /api/v1/notes/{id}` | | 204; 400; 404 |

Errors are `{"error": "..."}`. Descriptions are stored as sent (max 1 MiB): Next.js sanitizes HTML before calling. Do not expose this service to other clients until a Java sanitizer exists.

## Notes

- Notes API: collection `notes`, text fields max 1 MiB each, stored exactly as received (Next does the JS `trim()`; no sanitization, same as the Mongo path). Deploy order: ship this build before setting `JAVA_API_NOTES=true` on Vercel, otherwise note writes fail with the generic error (reads fall back to Mongo).
- Same Atlas database and `topics` collection as the web app, same document shape, no migration.
- `deleteTopic` parity quirk: the `$unset` of `parentTopicId` matches an ObjectId while stored values are strings, so it is a no-op (same as the Next.js code). Pinned by a test; fix separately.
- No indexes are created here; the Next.js app still creates them.
- Logs are JSON on stdout. Request lines contain method, route pattern, status, duration, user id and jti only.
