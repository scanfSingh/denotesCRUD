# Test Plan: java-backend-foundation

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Spring Boot 3 / Java 21 project builds and tests pass | `./gradlew test bootJar` succeeds; wrapper present | `backend/src/test/java/com/denotes/api/BuildSmokeTest.java` (context loads) plus reviewer runs Gradle | Mongo client mocked |
| 2 | Liveness/readiness health | liveness 200 UP without token or Mongo; readiness DOWN when ping fails; no `details` in body | `backend/src/test/java/com/denotes/api/HealthEndpointTest.java` | MockMvc, mocked Mongo health |
| 3 | 401 without valid token; bad sig, aud, iss, exp, alg, sub rejected | Each variant gets 401; valid token passes | `backend/src/test/java/com/denotes/api/security/JwtSecurityTest.java` | MockMvc, tokens built in test |
| 4 | Fail-fast env config | Missing `MONGODB_URI`/short `JAVA_API_SECRET` fails validation; no secret default | `backend/src/test/java/com/denotes/api/config/AppPropertiesTest.java` | none |
| 5 | Strict TLS | URI with `tlsAllowInvalidCertificates`, `tlsAllowInvalidHostnames`, `tlsInsecure`, `tls=false`, `ssl=false` rejected; valid srv URI accepted | `backend/src/test/java/com/denotes/api/config/MongoUriValidatorTest.java` | none |
| 6 | Logs contain no secrets | After requests with known token, secret and URI password, captured log output contains none of them | `backend/src/test/java/com/denotes/api/logging/LogRedactionTest.java` | Logback `ListAppender` |
| 7 | Stored document shape and userId scoping | Insert doc has ObjectId userId, string parent/subject, empty `linkedTopics`, dates, no `_class`; every filter has `userId: ObjectId(sub)` | `backend/src/test/java/com/denotes/api/topics/MongoTopicRepositoryTest.java` | Mockito `MongoCollection` |
| 8 | Validation, update semantics, cascade, ownership | Blank title 400; trim; absent/`""`/self parent cases; delete issues `$pull` and the ObjectId-typed parent `$unset`; other user's topic 404 | `backend/src/test/java/com/denotes/api/topics/TopicControllerTest.java`, `TopicServiceTest.java` | MockMvc, fake/mock repository |
| 9 | Token signing | HS256, `aud`, `iss`, `sub`, `exp = iat + 60`, unique `jti`; verifies with the secret; fails with another secret; never uses `AUTH_SECRET` | `lib/javaApi/__tests__/token.test.ts` | env vars, fixed clock |
| 10 | Disabled when config missing | `isJavaTopicsEnabled` false unless switch `"true"` and URL and secret valid (https or localhost) | `lib/javaApi/__tests__/config.test.ts` | env vars |
| 11 | Switch off: no Java calls, behaviour unchanged | `fetch` never called for all five actions; Mongo mocks used; existing tests (`topic-actions.sanitize`, `actions.deleteTopic-tombstone`) still pass | `app/__tests__/topic-actions.java.test.ts` and existing files | `fetch`, `@/lib/mongodb`, `@/lib/auth`, `next/cache`, `@/lib/rag/ingest` |
| 12 | Switch on: same return shapes and side effects | Create returns `{success,id}`; list/get return `Topic` with `Date` fields and no undefined keys; revalidate, reindex and tombstone called after success | `app/__tests__/topic-actions.java.test.ts`, `lib/javaApi/__tests__/topicsClient.test.ts` | same plus mocked `stateStore` |
| 13 | Failure policy | Read failures (timeout, 5xx, network) fall back to Mongo; write failures return generic error, Mongo write never called, fetch called once | `app/__tests__/topic-actions.java.test.ts`, `lib/javaApi/__tests__/client.test.ts` | `fetch` rejecting/5xx, `@/lib/mongodb` |
| 14 | CDK stack | Template has ECR, Fargate service, HTTPS listener and 80 to 443 redirect, two secrets without values, empty task role, scoped execution role, log retention, tasks in private subnets | `infra/test/api-stack.test.ts` | CDK `Template` (no AWS) |
| 15 | Dockerfile | Non-root user, JRE 21 base, exposes 8080 (static assertions on file text) | `infra/test/dockerfile.test.ts` | fs read |
| 16 | Exclusions | `tsconfig.json` excludes `backend` and `infra`; jest config ignores both; `.vercelignore` lists both | `app/__tests__/repo-exclusions.test.ts` | fs read |
| 17 | Docs list new env vars | `FEATURE_FLAGS.md` mentions `JAVA_API_TOPICS`, `JAVA_API_URL`, `JAVA_API_SECRET`; no `NEXT_PUBLIC_` Java var; `infra/README.md` has deploy steps | `app/__tests__/java-backend-docs.test.ts` | fs read |

## Notes
- Gaps (cannot be unit-tested): actual TLS handshake and certificate verification against Atlas, the Docker image building and running, ECS/ALB/ACM behaviour, and a real Java-to-Mongo round trip. The reviewer should record these as explicit gaps; mitigation is URI validation tests, static Dockerfile assertions and `cdk synth`. Reviewer may optionally run `docker build backend` if Docker is available.
- Java tests must not use Testcontainers or embedded Mongo downloads; repository behaviour is pinned through Mockito on `MongoCollection`.
- Infra tests run with `cd infra && npm ci && npm test`; the Java tests with `cd backend && ./gradlew test`. Neither is part of root `npm test` by design (criterion 16).
