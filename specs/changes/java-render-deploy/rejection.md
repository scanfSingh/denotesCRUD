# Rejection: java-render-deploy

Failed gates: 2 (spec conformance / regression), 3 (existing tests must not be weakened or broken)

## Issue 1: existing infra test now fails
`infra/test/dockerfile.test.ts:15` asserts `expect(text).toMatch(/SERVER_PORT=8080/)` against `backend/Dockerfile`.
This change removes `ENV SERVER_PORT=8080` from the Dockerfile (required), so this assertion is now false.
It is not run by root Jest (infra is ignored), and `infra/` has no node_modules here, so the full-suite gate did not catch it. The SKILL.md says to run `npm test` in `infra/`, so this is a real regression.

Fix: edit `infra/test/dockerfile.test.ts` line 15 to remove the `SERVER_PORT=8080` assertion (keep the `EXPOSE 8080` assertion). Optionally assert that no `ENV SERVER_PORT` line exists. This is a minimal, necessary exception to the "do not touch anything else in `infra/`" note in tasks.md. Record it in design.md Impacted Files and tasks.md, and re-check `infra/lib/api-stack.ts` for any reliance on the Dockerfile's `SERVER_PORT` (if the ECS task needs it, it must set the env itself).

## Other gates
Gates 1, 4, 5 (3025 tests pass), 6 (tsc 0, build 0) and `./gradlew clean build` passed. Blueprint, health path (`SecurityConfig.java:78` permits `/actuator/health/**`), JVM flags, docs and `.vercelignore` all conform.
