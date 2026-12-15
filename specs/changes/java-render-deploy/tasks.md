# Tasks: java-render-deploy

## Implementation Checklist
- [x] `backend/src/main/resources/application.yml`: change `server.port` to `${PORT:${SERVER_PORT:8080}}` and update the header comment.
- [x] `backend/Dockerfile`: remove `ENV SERVER_PORT=8080`, set JVM flags for 512 MB, keep `EXPOSE 8080`.
- [x] `backend/src/test/java/com/denotes/api/config/ServerPortTest.java`: PORT, SERVER_PORT fallback, default, and no ENV SERVER_PORT in Dockerfile.
- [x] `render.yaml`: add the Blueprint exactly as in design.md.
- [x] `.vercelignore`: add `render.yaml`.
- [x] `app/__tests__/repo-exclusions.test.ts`: assert `.vercelignore` contains `render.yaml`.
- [x] `app/__tests__/render-blueprint.test.ts`: Blueprint assertions per test.md.
- [x] `backend/README.md`: add `PORT` to the env table and a "Deploy on Render" section (Blueprint connect, secrets, health check, custom domain + CNAME, Atlas allowlist with `0.0.0.0/0` warning and strict TLS, Vercel env vars with topics before notes, rollback).
- [x] `QUICK_START.md`: update the Java backend section.
- [x] `FEATURE_FLAGS.md`: replace "deployed from `infra/`" with Render.
- [x] `.claude/skills/denotes-project/SKILL.md`: update the `backend/` / `infra/` layout line and add `render.yaml`.
- [x] `infra/README.md`: add a banner that Render is the current target and this stack is a later option (do not delete anything).
- [x] `infra/test/dockerfile.test.ts`: drop the `SERVER_PORT=8080` assertion (rejection issue 1); keep `EXPOSE 8080`, assert no `ENV SERVER_PORT`.
- [x] Run `npm test`, `npx tsc --noEmit`, and `./gradlew test` in `backend/`.

## Notes
- Order: Java config and Dockerfile, then Blueprint, then JS tests, then docs.
- The Dockerfile ENV removal is required: env vars override `application.yml` placeholders.
- Do not put any real URI, secret or IP range in docs or the Blueprint; use placeholders.
- Do not touch anything else in `infra/`.
