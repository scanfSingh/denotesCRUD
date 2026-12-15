# Design: java-backend-foundation

## Approach
Strangler step 1. Next.js stays the only public entry point. Each migrated server action keeps its signature and, when the server-only switch is on, replaces its Mongo block with a call to `lib/javaApi/topicsClient.ts`, which POSTs/GETs the Java service over HTTPS with `Authorization: Bearer <60 s HS256 token>`. Java verifies the token, scopes by `sub`, and operates on the same `topics` collection with exactly the same document shape. Next then does the side effects it owns today (`revalidatePath`, `scheduleUserContentReindex`, CV tombstone), so those stay single-sourced until their areas migrate. No CORS is needed (server-to-server).

Topics is chosen because it is a single collection, five actions, all ownership-checked by `userId`, and the side effects (reindex, revalidate, tombstone) can stay in Next. Subjects and notes reference topics; tasks and sharing involve multiple users and email, so they are worse first slices.

Decisions and justifications:
- **Switch.** New server-only env var `JAVA_API_TOPICS` (`"true"` enables; unset/anything else is off), plus `JAVA_API_URL` and `JAVA_API_SECRET`. All three are read at call time in `lib/javaApi/config.ts` (testable, no rebuild). It deliberately is not a `NEXT_PUBLIC_FF_*` flag and not in the DB-backed admin flags: those are inlined/exposed to the browser and designed for UI features, whereas this is infrastructure routing; an env var also gives Vercel instant rollback (change var, redeploy). DB-backed admin toggle is a possible later addition for gradual rollout. This is a documented deviation from skill convention 2; FEATURE_FLAGS.md gets a "Server-only backend switches" section. Enabled only if all three are present and URL is `https://` (or `http://localhost`), else treated as off with one warning log.
- **Failure policy.** Reads (`getTopics`, `getTopic`): on timeout (5 s default, `JAVA_API_TIMEOUT_MS`), network error, 5xx or 401/403, log and fall back to the existing Mongo code; they are idempotent so there is no risk, and it keeps the live site up during Java outages or a misdeployed secret. Writes (`createTopic`, `updateTopic`, `deleteTopic`): no fallback once the request may have reached Java. A timeout or 5xx is ambiguous (Java may have committed), and retrying via Mongo could double-insert a topic or re-run a cascade. They return the existing generic error (`Failed to create topic`, etc.) and log. The only "fallback" for writes is before sending (switch off, config invalid, token signing fails), which uses the Mongo path since nothing was sent. Definite 4xx responses map to the existing messages (`Title is required`, `Topic not found`). No automatic retries on writes.
- **Sanitization.** `sanitize-html` has no behavioural twin in Java, and divergence would change stored data. Next sanitizes `description` exactly as today before sending; Java enforces trim and a max size (1 MiB) only and stores as-is. Risk: Java trusts its sole, authenticated caller; a Java port (OWASP HTML Sanitizer with a golden-corpus test against `lib/security/xssCorpus.ts`) is a follow-up before any other client calls Java.
- **Side effects stay in Next.** Delete response includes `{source, cvKey}` of the removed topic so Next can call `addDismissedCvKey` (best-effort, non-blocking, as today).
- **Token.** HS256 JWT built with `node:crypto` (no new dependency): header `{alg:"HS256",typ:"JWT"}`, claims `iss:"denotes-web"`, `aud:"denotes-java-api"`, `sub:<userId>`, `iat`, `exp=iat+60`, `jti`. Secret is a new random value >= 32 bytes, distinct from `AUTH_SECRET`; the Auth.js session is never reused or decrypted. Java accepts 5 s clock skew, only HS256, requires `exp`, `aud`, `iss`, `sub` (24-hex). Replay inside 60 s over TLS is accepted for this slice (no per-request binding); `jti` is logged for tracing, not tracked. Rotation: Java accepts `JAVA_API_SECRET` and optional `JAVA_API_SECRET_PREVIOUS`; documented in README.
- **Existing quirks preserved (parity, not fixed).** (1) `deleteTopic` `$unset` of `parentTopicId` matches an ObjectId while stored values are strings, so it is a no-op today; Java repeats the same filter and a test pins it, with a comment. Flagged for a later, separate fix. (2) `updateTopic`: `parentTopicId` set only if non-blank and != topicId, cleared (null) on `""`, untouched when absent; same for `subjectId`. The Next client maps `FormData.get()` null to an omitted JSON field and `""` to `""`. (3) Invalid ObjectId strings today throw and surface as the generic failure (`getTopic` returns null); Java returns 400 and the client maps it identically. (4) `getTopics` today calls `ensureAppIndexes(db)`; Java does not create indexes. The Next path keeps calling it from other actions (`ensureAppIndexes` is used in `app/actions.ts` and stores) and indexes are best-effort; noted for the Java-only future.
- **Mongo and TLS.** Plain `MongoClient` and `Document` access (not Spring Data entity mapping) so no `_class` field and exact BSON types. `MONGODB_URI` is the same Atlas URI; the database is the URI's default database (startup fails if absent, instead of silently using `test`). A `MongoUriValidator` rejects `tlsAllowInvalidCertificates`, `tlsAllowInvalidHostnames`, `tlsInsecure`, `tls=false`/`ssl=false`; `mongodb+srv` implies TLS. Atlas network access: Fargate tasks use public IP-less private subnets with one NAT gateway whose Elastic IP the owner adds to the Atlas IP access list (cheaper than PrivateLink; a public-subnet task would have a changing IP).
- **Logging.** Spring Boot 3.5 structured logging (`logging.structured.format.console=ecs` or logstash JSON) to stdout, picked up by the awslogs driver. A request filter logs method, route, status, duration, userId and jti only; never headers, bodies, query strings with secrets or the URI. A `@ConfigurationProperties` class has no secrets in `toString`. Test captures log output after sending requests with a known token/secret/URI password and asserts absence.
- **Cron jobs (note only).** The two daily Vercel crons (`/api/cron/practice-reminders` 13:30 UTC, `/api/cron/announcement-emails` 14:00 UTC in `vercel.json`) will move to EventBridge Scheduler in a later change; not built here.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/javaApi/config.ts` | add | Reads `JAVA_API_TOPICS`, `JAVA_API_URL`, `JAVA_API_SECRET`, `JAVA_API_TIMEOUT_MS` at call time; `isJavaTopicsEnabled()` |
| `lib/javaApi/token.ts` | add | `signServiceToken(userId)`; HS256 via `node:crypto`; 60 s TTL |
| `lib/javaApi/client.ts` | add | `javaFetch` with timeout, bearer header, error classes (`JavaApiUnavailable`, `JavaApiHttpError`), no secret logging |
| `lib/javaApi/topicsClient.ts` | add | create/list/get/update/delete wrappers, JSON to `Topic` (ISO string to `Date`, omit undefined) |
| `lib/javaApi/__tests__/*.test.ts` | add | token, config, client, topicsClient (`@jest-environment node`, mock `fetch`) |
| `app/actions.ts` | modify | Five topic actions branch on `isJavaTopicsEnabled()`; Mongo code untouched in the else/fallback path |
| `app/__tests__/topic-actions.java.test.ts` | add | Routing, parity of return shapes, fallback policy, side effects |
| `FEATURE_FLAGS.md` | modify | "Server-only backend switches" section |
| `QUICK_START.md` | modify | Optional env vars list (names only) |
| `.claude/skills/denotes-project/SKILL.md` | modify | Layout (`backend/`, `infra/`, `lib/javaApi/`) and env var names |
| `tsconfig.json` | modify | `exclude`: add `backend`, `infra` |
| `jest.config.ts` | modify | `testPathIgnorePatterns` and `modulePathIgnorePatterns` add `<rootDir>/backend/`, `<rootDir>/infra/` |
| `app/__tests__/repo-exclusions.test.ts` | add | Asserts tsconfig/jest/.vercelignore exclusions |
| `.vercelignore` | add | `backend`, `infra` (file does not exist today) |
| `.gitignore` | modify | `backend/build`, `backend/.gradle`, `infra/node_modules`, `infra/cdk.out` |
| `backend/settings.gradle`, `build.gradle`, `gradlew`, `gradlew.bat`, `gradle/wrapper/*` | add | Spring Boot 3.5.x, Java 21 toolchain, Gradle 8.14 wrapper |
| `backend/src/main/java/com/denotes/api/DenotesApiApplication.java` | add | Entry point |
| `backend/src/main/java/com/denotes/api/config/AppProperties.java` | add | Validated env-bound config (`MONGODB_URI`, `JAVA_API_SECRET`, `JAVA_API_SECRET_PREVIOUS`, audience, issuer) |
| `backend/src/main/java/com/denotes/api/config/MongoConfig.java`, `MongoUriValidator.java` | add | Strict TLS client, db from URI |
| `backend/src/main/java/com/denotes/api/security/*` | add | `SecurityConfig` (stateless, JWT resource server, HS256 only, aud/iss/exp validators), `UserIdPrincipal` |
| `backend/src/main/java/com/denotes/api/logging/RequestLogFilter.java` | add | Safe request logging |
| `backend/src/main/java/com/denotes/api/topics/{TopicController,TopicService,TopicRepository,MongoTopicRepository,TopicDto,TopicRequest}.java` | add | Topic endpoints and logic |
| `backend/src/main/java/com/denotes/api/error/ApiExceptionHandler.java` | add | `{error}` bodies, no stack traces |
| `backend/src/main/resources/application.yml` | add | Placeholders only, actuator exposure limited to health |
| `backend/src/test/java/...` | add | Security, health, config validation, topic controller (MockMvc), repository (Mockito on `MongoCollection`), logging tests |
| `backend/Dockerfile`, `backend/.dockerignore` | add | Multi-stage, non-root, JRE 21 |
| `backend/README.md` | add | Run locally, env vars, API contract |
| `infra/package.json`, `tsconfig.json`, `cdk.json`, `jest.config.js` | add | Own deps (aws-cdk-lib, constructs), isolated from root |
| `infra/bin/denotes-api.ts`, `infra/lib/api-stack.ts` | add | Stack |
| `infra/test/api-stack.test.ts` | add | CDK `Template` assertions |
| `infra/README.md` | add | Manual deploy steps |
| `specs/changes/java-backend-foundation/*` | add | This spec |

## Data Model
None. Same Atlas database, same `topics` collection, same document shape; no migration, no new indexes. Java writes, for create: `{title, description, linkedTopics: [], userId: ObjectId, createdAt, updatedAt}` plus `parentTopicId`/`subjectId` strings only when non-blank. Both runtimes can read and write the same documents concurrently.

## Server Actions / API
Java API (all require bearer token; userId = `sub`; all filters include `userId: ObjectId(sub)`):

| Route | Auth required | Input | Output |
| ----- | ------------- | ----- | ------ |
| `GET /actuator/health/liveness` | No | none | `{"status":"UP"}` |
| `GET /actuator/health/readiness` | No | none | `{"status":"UP"\|"DOWN"}` (Mongo ping) |
| `POST /api/v1/topics` | Yes | `{title, description?, parentTopicId?, subjectId?}` | 201 `{id}`; 400 `{error:"Title is required"}` |
| `GET /api/v1/topics` | Yes | none | 200 `Topic[]` sorted `createdAt` desc, same fields as `getTopics` (ISO dates, undefined omitted) |
| `GET /api/v1/topics/{id}` | Yes | path id | 200 `Topic`; 404 |
| `PUT /api/v1/topics/{id}` | Yes | `{title, description?, parentTopicId?, subjectId?}` (absent = unchanged, `""` = clear) | 204; 400; 404 `{error:"Topic not found"}` |
| `DELETE /api/v1/topics/{id}` | Yes | path id | 200 `{source?, cvKey?}`; 404 `{error:"Topic not found"}` |

Any invalid/missing token: 401 with empty `WWW-Authenticate: Bearer` and no detail.

Next.js server actions (signatures unchanged, auth still `getCurrentUserId()`):

| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `createTopic(formData)` | Yes (session) | unchanged | unchanged `{success, id}` or `{success:false,error}` |
| `getTopics()` | Yes | none | unchanged `Topic[]` |
| `getTopic(id)` | Yes | unchanged | unchanged `Topic \| null` |
| `updateTopic(id, formData)` | Yes | unchanged | unchanged |
| `deleteTopic(id)` | Yes | unchanged | unchanged; tombstone from the Java response's `cvKey` |

## UI
None. No components, routes or navigation change. All new Next code is server-only (`lib/javaApi/*` imports `node:crypto` and must not be imported from client components).

## Feature Flag / Env
Next.js (Vercel, server-only, none prefixed `NEXT_PUBLIC_`):
- `JAVA_API_TOPICS` (off by default; `"true"` enables)
- `JAVA_API_URL` (e.g. `https://api.denotes.co.in`)
- `JAVA_API_SECRET` (new, >= 32 bytes random; never `AUTH_SECRET`)
- `JAVA_API_TIMEOUT_MS` (optional, default 5000)

Java service (ECS, from Secrets Manager or task env): `MONGODB_URI` (secret), `JAVA_API_SECRET` (secret), `JAVA_API_SECRET_PREVIOUS` (optional secret), `JAVA_API_AUDIENCE` (default `denotes-java-api`), `JAVA_API_ISSUER` (default `denotes-web`), `SERVER_PORT` (default 8080), `LOG_LEVEL` (default `INFO`).

Infra (`infra/`): CDK context `certificateArn` (required), `domainName` (default `api.denotes.co.in`, used for outputs only), optional `desiredCount`; no AWS account IDs hard-coded (env from `CDK_DEFAULT_ACCOUNT/REGION`; no context lookups, so `cdk synth` works offline).

CDK stack (`ApiStack`), dev-sized:
- VPC: 2 AZs, 1 NAT gateway (EIP for the Atlas allowlist), tasks in private subnets, ALB in public subnets.
- ECR repository `denotes-api` (scan on push, lifecycle keep last 10, removal policy RETAIN).
- ECS cluster, Fargate service, 0.25 vCPU / 512 MiB, desired count 1, container health check and ALB target health on `/actuator/health/liveness`, circuit-breaker rollback enabled.
- ALB: 443 listener with the imported ACM certificate (TLS 1.2+ policy), 80 redirects to 443; security groups: ALB open to 80/443, task only from ALB on 8080.
- Secrets Manager: two empty secrets (`denotes/api/mongodb-uri`, `denotes/api/java-api-secret`) created without values; owner populates via CLI; injected with `ecs.Secret.fromSecretsManager`.
- IAM: task role has no policies; execution role limited to ECR pull for this repo, log writes to its group, and `GetSecretValue` on the two secrets.
- Logs: CloudWatch group, 30-day retention, `awslogs` driver.
- Outputs: ALB DNS name (owner creates the `api.denotes.co.in` CNAME), repo URI, secret ARNs, NAT EIP.
- Out of scope, noted: EventBridge Scheduler for the two crons; WAF; autoscaling; CI/CD; deployment itself.
