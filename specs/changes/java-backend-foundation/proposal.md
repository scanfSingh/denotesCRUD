# Proposal: java-backend-foundation

## Problem Statement
The owner wants the denotes backend rewritten in Java and hosted on AWS, migrated one area at a time (strangler pattern) so the live Vercel site keeps working at every step. Nothing exists yet: no Java service, no service-to-service auth, no flag to route an action to it, and no AWS infrastructure definition. This first change lays that foundation and migrates the smallest self-contained slice (Topics CRUD) behind an off-by-default switch, with no user-visible change.

## Goals
- A Spring Boot 3 / Java 21 service in `backend/` (Gradle wrapper) with a health endpoint, a strict-TLS MongoDB connection to the same Atlas database, env-only configuration and secret-free structured logs.
- Server-to-server auth: the Next.js server signs a ~60 s HS256 token (userId, audience, issuer, expiry) with a new dedicated secret `JAVA_API_SECRET`; Java verifies signature, algorithm, expiry, issuer and audience on every request and scopes all data by that userId. The browser never calls Java; server action signatures are unchanged.
- Topics CRUD (`createTopic`, `getTopics`, `getTopic`, `updateTopic`, `deleteTopic`) served by Java when a server-side switch is on, with identical document shape, validation, ownership checks and return values. Off by default; when off, behaviour is byte-for-byte today's.
- A documented, justified failure policy (reads fall back to Mongo, writes never do).
- AWS CDK (TypeScript) in `infra/`: ECR, ECS Fargate, ALB with HTTPS, Secrets Manager, least-privilege IAM, CloudWatch logs; plus a README with manual deploy steps.
- Tests: JUnit 5 + MockMvc (Java), Jest (token, client, switch, action routing, config exclusions, CDK assertions). No real services.
- Existing Next build, `tsc` and Jest ignore `backend/` and `infra/`; `.vercelignore` keeps them out of Vercel uploads.

## Non-Goals
- Deploying anything (AWS keys are currently rejected with InvalidClientTokenId); only code and manual steps are delivered.
- Migrating `linkTopics`, `unlinkTopics`, sharing, subjects, notes, tasks, auth or any other area.
- EventBridge Scheduler for the two daily crons (`/api/cron/practice-reminders`, `/api/cron/announcement-emails`); later change, noted in design only.
- Porting `sanitizeHtml` to Java (Next keeps sanitizing before the call; see design).
- Changing the data model, fixing existing quirks in topic behaviour, adding Java-side index creation, Atlas PrivateLink, CI/CD pipelines, autoscaling, or DNS automation.
- Any UI change or new NEXT_PUBLIC flag.

## Acceptance Criteria
- [ ] `backend/` contains a Spring Boot 3 / Java 21 Gradle project with a committed wrapper; `cd backend && ./gradlew test` passes offline from mocks and `./gradlew bootJar` produces a runnable jar.
- [ ] `GET /actuator/health/liveness` returns 200 `{"status":"UP"}` with no auth and no Mongo dependency; `GET /actuator/health/readiness` also checks Mongo; health responses never show connection details.
- [ ] Every other path returns 401 without a valid token. Tokens with a bad signature, wrong or missing audience, wrong issuer, expired `exp`, `alg` other than HS256 (including `none`), or a `sub` that is not a 24-hex ObjectId are rejected with 401.
- [ ] The service starts only if `MONGODB_URI` and `JAVA_API_SECRET` (>= 32 bytes) are set; all configuration comes from environment variables, with no secrets or defaults for secrets in committed files.
- [ ] The Mongo client uses TLS with normal certificate and hostname verification; startup fails if the URI sets `tlsAllowInvalidCertificates`, `tlsAllowInvalidHostnames`, `tlsInsecure` or `tls=false`.
- [ ] Logs are structured JSON and never contain the token, the `Authorization` header, `JAVA_API_SECRET` or Mongo credentials (asserted by a test that captures log output).
- [ ] Java topic endpoints store documents with exactly the shape `createTopic` writes today (`userId` as ObjectId, `parentTopicId`/`subjectId` as strings, `linkedTopics` as ObjectId array, `createdAt`/`updatedAt` as dates, no `_class` field) and filter every query by the token's userId.
- [ ] Java validation matches the actions: blank/missing title rejected ("Title is required"), title trimmed, `updateTopic` parent/subject semantics (set / clear on "" / unchanged when absent / self-parent ignored) identical, delete cascades (`$pull` from `linkedTopics`, `$unset` parent) identical, a topic owned by another user is "Topic not found".
- [ ] `lib/javaApi/` signs tokens with `JAVA_API_SECRET` (HS256, aud, iss, iat, exp = iat + 60 s, jti), never reuses `AUTH_SECRET`/`NEXTAUTH_SECRET`, and refuses to run (disabled) when URL or secret is missing.
- [ ] With `JAVA_API_TOPICS` unset or not `"true"`, the five topic actions never call `fetch` and behave exactly as before; existing topic action tests pass unchanged.
- [ ] With `JAVA_API_TOPICS=true`, the five topic actions call Java and return the same shapes as today (`{success, id}`, `{success:false,error}`, `Topic[]` with `Date` fields and omitted undefined fields, `Topic | null`); `revalidatePath`, `scheduleUserContentReindex` and the CV tombstone still happen in Next after a successful write.
- [ ] When Java fails: `getTopics`/`getTopic` fall back to the Mongo path; `createTopic`/`updateTopic`/`deleteTopic` do not fall back after the request was sent (return the existing generic error) and therefore cannot double-write.
- [ ] `infra/` synthesizes (`npx cdk synth`, no AWS credentials needed) a stack with ECR repo, Fargate service behind an HTTPS ALB (HTTP redirects to HTTPS), Secrets Manager secrets, CloudWatch log group, and a task role with no permissions; the execution role can read only the two secrets; no secret values appear in code or the template.
- [ ] `backend/Dockerfile` builds a non-root, JRE-21 image of the service.
- [ ] `infra/README.md` documents the manual deploy steps (certificate, secrets, image push, `cdk deploy`, DNS CNAME, Atlas allowlist, Vercel env vars, rollout and rollback of the switch).
- [ ] `npx tsc --noEmit`, `npm test` and `npm run build` at the repo root neither type-check nor collect tests from `backend/` or `infra/`; `.vercelignore` lists `backend` and `infra`.
- [ ] `FEATURE_FLAGS.md` and `.env`-related docs list the new server-only variables; no `NEXT_PUBLIC_` variable is added.

## Background
- Topic actions live in `app/actions.ts` (`createTopic` ~L775, `getTopics` ~L825, `getTopic` ~L864, `updateTopic` ~L906, `deleteTopic` ~L965). All start with `getCurrentUserId()` and scope by `userId: new ObjectId(userId)`.
- Document shape in the `topics` collection: `{_id, title, description (sanitized HTML), linkedTopics: ObjectId[], userId: ObjectId, parentTopicId?: string, subjectId?: string, source?: "cv", cvKey?, createdAt, updatedAt}`. `parentTopicId`/`subjectId` are stored as strings, while `deleteTopic` queries `parentTopicId` with an ObjectId (so the unset cascade matches nothing today). Parity requires reproducing, not fixing, this; flagged in the design.
- `deleteTopic` also writes a CV tombstone via `addDismissedCvKey` (`lib/jobReady/stateStore.ts`), and mutations call `revalidatePath("/topics")` and `scheduleUserContentReindex`.
- Description HTML is sanitized with `sanitize-html` (`lib/security/sanitizeHtml.ts`), which has no exact Java equivalent.
- Feature flags are `NEXT_PUBLIC_FF_*` env vars in `lib/featureFlags.ts` with DB-backed runtime overrides (`lib/featureFlagOverrides.ts`); they are exposed to the client, which does not suit a backend routing switch.
- `lib/mongodb.ts` uses normal TLS verification; `lib/logger.ts` already scrubs secrets and emails.
- `tsconfig.json` includes `**/*.ts(x)` and `jest.config.ts` ignores only `node_modules` and `.next`, so new top-level TypeScript in `infra/` would currently be type-checked and tested. There is no `.vercelignore` and no `.github/` folder.
- Vercel cron jobs are declared in `vercel.json`.
