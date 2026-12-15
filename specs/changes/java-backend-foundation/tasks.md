# Tasks: java-backend-foundation

## Implementation Checklist
### Repo hygiene (first, so nothing new breaks Vercel)
- [x] Add `backend` and `infra` to `exclude` in `tsconfig.json`
- [x] Add `<rootDir>/backend/` and `<rootDir>/infra/` to `testPathIgnorePatterns` and `modulePathIgnorePatterns` in `jest.config.ts`
- [x] Create `.vercelignore` (`backend`, `infra`)
- [x] Extend `.gitignore` (`backend/build`, `backend/.gradle`, `infra/node_modules`, `infra/cdk.out`)
- [x] Add `app/__tests__/repo-exclusions.test.ts`

### Java service (`backend/`)
- [x] Generate Gradle project: `settings.gradle`, `build.gradle` (Spring Boot 3.5.x, Java 21 toolchain, web, security, oauth2-resource-server, actuator, mongodb-driver-sync, validation, test deps) and commit the Gradle 8.14 wrapper
- [x] `application.yml` with env placeholders only; actuator exposes only health (liveness/readiness, no details); structured JSON console logging
- [x] `AppProperties` (validated: `MONGODB_URI`, `JAVA_API_SECRET` >= 32 bytes, optional previous secret, audience, issuer) with secret-free `toString`
- [x] `MongoUriValidator` + `MongoConfig` (strict TLS, db from URI, fail fast)
- [x] `SecurityConfig`: stateless, HS256-only `JwtDecoder` with timestamp (5 s skew), issuer, audience and 24-hex `sub` validators; health permitAll, everything else authenticated; 401 handler without detail
- [x] `RequestLogFilter` (method, route, status, duration, userId, jti only)
- [x] `ApiExceptionHandler` (`{error}` bodies, no stack traces)
- [x] `TopicRepository` interface + `MongoTopicRepository` (raw `Document`, exact BSON types, all filters include userId ObjectId)
- [x] `TopicService` (title required/trim, description cap, update semantics, delete cascade incl. the parity-preserving ObjectId parent filter, returns cv info)
- [x] `TopicController` + DTOs for the five endpoints
- [x] Tests: security (bad sig, wrong aud/iss, expired, alg none, non-HS256, bad sub, missing token), health, config/URI validation, topic controller via MockMvc with a fake repository, `MongoTopicRepository` filters/documents via Mockito on `MongoCollection`, log redaction capture test
- [x] `backend/Dockerfile` (multi-stage, non-root, JRE 21, `SERVER_PORT` 8080) and `.dockerignore`
- [x] `backend/README.md` (local run with env vars, API contract, token format)

### Next.js client
- [x] `lib/javaApi/config.ts` (call-time env reads, `isJavaTopicsEnabled`)
- [x] `lib/javaApi/token.ts` (HS256 sign with `node:crypto`, 60 s)
- [x] `lib/javaApi/client.ts` (timeout, error classes, no secret logging)
- [x] `lib/javaApi/topicsClient.ts` (five wrappers, response mapping to `Topic`)
- [x] Jest tests for config, token (verify with `jose` or manual HMAC, tamper, TTL), client (timeout, 5xx, 4xx) and topicsClient mapping
- [x] Branch `createTopic` on the switch; no fallback after send
- [x] Branch `updateTopic` on the switch; no fallback after send
- [x] Branch `deleteTopic` on the switch; tombstone from response; no fallback after send
- [x] Branch `getTopics` on the switch; fall back to Mongo on failure
- [x] Branch `getTopic` on the switch; fall back to Mongo on failure
- [x] `app/__tests__/topic-actions.java.test.ts` (off = no fetch, on = routing and shapes, failure policy, side effects)

### Infra (`infra/`)
- [x] Scaffold `package.json`, `tsconfig.json`, `cdk.json`, `jest.config.js` (own `node_modules`)
- [x] `lib/api-stack.ts`: VPC + NAT, ECR, cluster, task definition, service, ALB + listeners, secrets, IAM, log group, outputs
- [x] `bin/denotes-api.ts` app entry reading context
- [x] `test/api-stack.test.ts` (HTTPS listener + redirect, no secret values, task role empty, execution role scoped, log retention, private subnets)
- [x] `infra/README.md` manual deploy steps and rollback

### Docs
- [x] `FEATURE_FLAGS.md` server-only switches section
- [x] `QUICK_START.md` optional env var names
- [x] Update `.claude/skills/denotes-project/SKILL.md` layout and env names

## Notes
- Do the hygiene tasks first and run `npx tsc --noEmit` and `npm test` to prove the exclusions work before adding `infra/` TypeScript.
- Run Gradle offline-capable where possible; tests must not need Docker, network or a real Mongo (no Testcontainers).
- Next-side tests that import `node:crypto`/`fetch` mocks need `/** @jest-environment node */`.
- Do not add any value for `JAVA_API_SECRET`/`MONGODB_URI` to any committed file, including test fixtures that look like real secrets (use obvious dummies).
- `infra/` `cdk synth` must run without AWS credentials; avoid `fromLookup`.
- Do not fix the `parentTopicId` ObjectId/string quirk in this change.
- Do not deploy; do not commit or push.
