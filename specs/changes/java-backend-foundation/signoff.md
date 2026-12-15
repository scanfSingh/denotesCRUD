# Signoff: java-backend-foundation

Generated: 2026-12-15
Branch: feature/java-backend-foundation

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | PASS | All tasks `[x]` |
| 2 Spec conformance | PASS | Files match design; no stubs/TODOs/console output found |
| 3 Acceptance criteria | PASS | See below; no existing tests modified/deleted/skipped |
| 4 Safety & hygiene | PASS | See security notes |
| 5 Jest (root) | PASS | 296 suites, 2980 tests |
| 6 tsc + build | PASS | `tsc --noEmit` exit 0; `npm run build` exit 0 |
| Extra: Gradle | PASS | `./gradlew clean build` OK, 0 failures/skips |
| Extra: infra | PASS | `npx jest` 12/12; `cdk synth` with dummy certificateArn exit 0, no secret values in template |
| Extra: docker build | GAP | Docker daemon not running here; not verified (Dockerfile content covered by infra/test/dockerfile.test.ts) |

## Acceptance Criteria
- [x] Gradle project, wrapper, bootJar, tests offline — `backend/build.gradle`, `backend/gradle/wrapper/`
- [x] Health liveness/readiness, no details — `backend/src/main/resources/application.yml`, `config/MongoConfig.java` (HealthEndpointTest)
- [x] 401 for missing/invalid tokens (sig, aud, iss, exp, alg, sub) — `security/SecurityConfig.java` (HS256-only decoder, timestamp 5s, issuer, aud/exp/24-hex sub validator); JwtSecurityTest
- [x] Startup requires MONGODB_URI and secret >= 32 bytes — `config/AppProperties.java`
- [x] Strict TLS, rejects relaxations — `config/MongoUriValidator.java`
- [x] Logs never contain tokens/secrets/URI — `logging/RequestLogFilter.java` (whitelisted fields), AppProperties.toString; LogRedactionTest
- [x] Document shape and userId scoping on every query — `topics/MongoTopicRepository.java` (all filters include userId ObjectId, including by-id get/update/delete)
- [x] Validation and update/delete semantics parity — `topics/TopicService.java`
- [x] Token signing, dedicated secret, disabled when misconfigured — `lib/javaApi/token.ts`, `lib/javaApi/config.ts`
- [x] Off = no fetch, existing behaviour — `lib/javaApi/config.ts:29` (strict `=== "true"`), `app/actions.ts` branches; `app/__tests__/topic-actions.java.test.ts`
- [x] On = same shapes and side effects — `app/actions.ts` (create/update/delete/get/list), `lib/javaApi/topicsClient.ts`
- [x] Failure policy: reads fall back; writes only fall back on JavaApiNotSent — `lib/javaApi/client.ts`, `app/actions.ts`
- [x] CDK stack: private subnets, HTTP to HTTPS redirect, no secret values, empty task role — `infra/lib/api-stack.ts`
- [x] Non-root JRE 21 Dockerfile — `backend/Dockerfile` (image build unverified, see gap)
- [x] infra README, exclusions, `.vercelignore` (backend, infra), `.gitignore`, tsconfig/jest excludes
- [x] Docs list server-only env vars, no NEXT_PUBLIC added — `FEATURE_FLAGS.md:149-156`, `QUICK_START.md:95`

## Security notes
- `lib/javaApi` is imported only by `app/actions.ts` ("use server") and itself; no client component imports it. Token minted server-side from session userId.
- No build output, env files or secrets tracked; wrapper jar (sha256 7d3a4ac4...6172) is the stock Gradle 8.14 jar and runs.
- `parentTopicId` ObjectId/string quirk preserved deliberately, as specified.

## Known issues
- `docker build` not run (no Docker daemon in this environment).
- Local `main` is stale relative to the branch base (perf-* merges appear in `git diff main`); review was against the base commit 8858068.
- `cdk synth` printed a non-fatal telemetry/network notice (blocked host); synth itself succeeded.
