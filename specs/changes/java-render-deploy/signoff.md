# Signoff: java-render-deploy

Generated: 2026-12-15
Branch: feature/java-render-deploy (attempt 2)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All tasks `[x]`, including the added infra test fix |
| 2 Spec conformance | pass | Attempt-1 issue resolved; `infra/test/dockerfile.test.ts` is now in design.md Impacted Files; `infra/lib/api-stack.ts:84` sets `SERVER_PORT` itself, so no stack change |
| 3 Acceptance criteria | pass | See below; no tests deleted or skipped |
| 4 Safety and hygiene | pass | Secrets are `sync: false`; no values in the Blueprint |
| 5 Jest | pass | Root: 299 suites, 3025 tests. `infra/` `npm test`: 2 suites, 12 tests, including `dockerfile.test.ts` |
| 6 tsc and build | pass | `tsc --noEmit` exit 0; `npm run build` exit 0; `./gradlew clean build` in backend/ BUILD SUCCESSFUL (daemon stopped) |

## Acceptance Criteria
- [x] Blueprint defines one docker web service from `backend/` — `render.yaml:4`
- [x] `healthCheckPath`, plan, region, autoDeploy, branch and buildFilter — `render.yaml:5-10`
- [x] Secrets declared with `sync: false` and no value — `render.yaml:17,19`
- [x] Non-secret config set inline — `render.yaml`
- [x] `server.port` resolves PORT, then SERVER_PORT, then 8080 — `backend/src/main/resources/application.yml:3`, covered by `ServerPortTest.java`
- [x] Dockerfile has no `ENV SERVER_PORT`, tuned JVM flags, `EXPOSE 8080` — `backend/Dockerfile`, asserted in `infra/test/dockerfile.test.ts` and `ServerPortTest.java`
- [x] Render docs in `backend/README.md`
- [x] Other docs updated (`QUICK_START.md`, `FEATURE_FLAGS.md`, SKILL.md, `infra/README.md`), and `infra/` still exists
- [x] `render.yaml` in `.vercelignore:3`, covered by `app/__tests__/repo-exclusions.test.ts`
- [x] `npm test` and `./gradlew` pass

## Known issues
None.
