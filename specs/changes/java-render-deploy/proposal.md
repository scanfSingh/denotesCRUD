# Proposal: java-render-deploy

## Problem Statement
The Java API in `backend/` (topics and notes slices) has no host yet. The owner chose Render instead of AWS. The existing `infra/` AWS CDK stack is no longer the current target, and the Spring app only reads `SERVER_PORT`, while Render injects `PORT`. This change makes the service deployable on Render with a committed Blueprint, keeps secrets out of git, and documents the Atlas allowlist and Vercel cut-over. No user-visible change.

## Goals
- Root `render.yaml` Blueprint for one Docker web service, deployed from `backend/`.
- The Spring app binds to Render's `PORT`.
- Dockerfile and JVM settings are suitable for a 512 MB instance.
- Documented Atlas allowlist using Render's regional outbound IPs, with strict TLS kept.
- Step-by-step Render setup docs; Render marked as the current target, `infra/` kept as a documented later option.
- Automated checks for the Blueprint and the port binding.

## Non-Goals
- No changes to topics/notes API behaviour, auth or the Next.js client (`lib/javaApi/*`).
- No deletion or edits to the CDK code under `infra/` (only a status note in `infra/README.md`).
- No CI/CD beyond Render autoDeploy; no WAF, autoscaling, or cron migration.
- No static outbound IP add-on; no Render-managed database.
- Flipping `JAVA_API_TOPICS` / `JAVA_API_NOTES` in production is an owner action, not part of this change.

## Acceptance Criteria
- [ ] `render.yaml` at the repo root defines exactly one service with `type: web`, `runtime: docker`, `dockerfilePath: ./backend/Dockerfile`, `dockerContext: ./backend`.
- [ ] The Blueprint sets `healthCheckPath` to an existing actuator health route, `plan: starter`, `region: singapore`, `autoDeploy: true`, `branch: main`, and `buildFilter.paths` containing only `backend/**` (plus `render.yaml` is not required).
- [ ] `MONGODB_URI` and `JAVA_API_SECRET` are declared with `sync: false` and have no `value`; no env var in the Blueprint has both a secret-like name and a value.
- [ ] Non-secret config (`JAVA_API_AUDIENCE`, `JAVA_API_ISSUER`, `LOG_LEVEL`) is set inline.
- [ ] With `PORT=10000` and no `SERVER_PORT`, the app resolves `server.port` to 10000; with neither set it resolves to 8080.
- [ ] The Dockerfile no longer sets `ENV SERVER_PORT` (it would override `PORT`), its JVM flags leave headroom on 512 MB, and `EXPOSE` documents the default port.
- [ ] `backend/README.md` documents Render setup in order: Blueprint connect, secrets, deploy and health check, custom domain `api.denotes.co.in` with CNAME, Atlas allowlist (Render outbound IP ranges from the dashboard; explicit warning against `0.0.0.0/0`; strict TLS unchanged), then Vercel env vars with topics enabled before notes.
- [ ] `QUICK_START.md`, `FEATURE_FLAGS.md`, `.claude/skills/denotes-project/SKILL.md` and `infra/README.md` no longer present AWS as the current target and point to the Render docs; `infra/` still exists.
- [ ] `render.yaml` is in `.vercelignore`, and the repo-exclusions test covers it.
- [ ] `npm test` (including the new Blueprint test) and `./gradlew test` in `backend/` pass.

## Background
- `backend/Dockerfile` is multi-stage (Temurin 21), runs as non-root user `app`, has `ENV SERVER_PORT=8080`, `EXPOSE 8080`, and `-XX:MaxRAMPercentage=75`; no `HEALTHCHECK`.
- `backend/src/main/resources/application.yml` uses `server.port: ${SERVER_PORT:8080}`. Spring relaxed binding means an env var `SERVER_PORT` set in the image overrides any `${PORT}` placeholder in the YAML, so the Dockerfile ENV must go.
- Health endpoints: `/actuator/health/liveness` (no Mongo) and `/actuator/health/readiness` (includes a Mongo ping), no details exposed.
- Env contract: `MONGODB_URI`, `JAVA_API_SECRET` (required, fail-fast), `JAVA_API_SECRET_PREVIOUS`, `JAVA_API_AUDIENCE`, `JAVA_API_ISSUER`, `LOG_LEVEL`. `MongoUriValidator` rejects insecure TLS options.
- `infra/` (AWS CDK) used a NAT with a fixed Elastic IP for the Atlas allowlist; on Render the equivalent is the regional outbound IP ranges.
- Repo exclusions: `tsconfig.json`, `jest.config.ts` and `.vercelignore` exclude `backend` and `infra`, covered by `app/__tests__/repo-exclusions.test.ts`.
