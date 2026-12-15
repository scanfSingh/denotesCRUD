# Design: java-render-deploy

## Approach
Add a minimal root `render.yaml` Blueprint describing one Docker web service built from `backend/`. Secrets are `sync: false` so Render prompts for them in the dashboard on first Blueprint sync and they never enter git. The app reads `PORT` with the existing `SERVER_PORT` as a fallback: `server.port: ${PORT:${SERVER_PORT:8080}}`. The Dockerfile drops its `ENV SERVER_PORT=8080` (env beats YAML placeholders, so it would pin the port and ignore `PORT`) and tunes the JVM for 512 MB.

The Blueprint is kept deliberately small. render.com docs were not reachable from the sandbox when this was written, so only long-standing fields from memory are used (see below). Anything newer or optional is left out so an unknown field cannot invalidate the file. The owner should confirm with the Blueprint validation shown in the dashboard (or `render blueprints validate render.yaml` if the Render CLI is installed) before merging.

Fields relied on (all long-established Blueprint spec fields):
`services[]`, `type: web`, `name`, `runtime: docker`, `dockerfilePath`, `dockerContext`, `plan: starter`, `region: singapore`, `branch`, `autoDeploy`, `healthCheckPath`, `buildFilter.paths`, `envVars[]` with `key` + `value`, or `key` + `sync: false`.
Deliberately not used: `autoDeployTrigger` (newer; `autoDeploy: true` is the older, still-accepted form), `ignoredPaths`, `domains`, `envVarGroups`, `previews`, `maxShutdownDelaySeconds`, `disk`, `scaling`.
Known caveat: paths in `dockerfilePath` / `dockerContext` are repo-root relative; `./backend/Dockerfile` and `./backend`.

Blueprint shape:
```yaml
services:
  - type: web
    name: denotes-api
    runtime: docker
    plan: starter
    region: singapore
    branch: main
    dockerfilePath: ./backend/Dockerfile
    dockerContext: ./backend
    healthCheckPath: /actuator/health/liveness
    autoDeploy: true
    buildFilter:
      paths:
        - backend/**
    envVars:
      - key: MONGODB_URI
        sync: false
      - key: JAVA_API_SECRET
        sync: false
      - key: JAVA_API_AUDIENCE
        value: denotes-java-api
      - key: JAVA_API_ISSUER
        value: denotes-web
      - key: LOG_LEVEL
        value: INFO
```
Decisions:
- `healthCheckPath` is liveness, not readiness. Readiness pings Mongo; if Atlas blips, Render would fail checks and restart or block a deploy even though the process is fine. After first deploy the owner verifies Mongo reachability by calling readiness once (documented). Unauthenticated health routes are already public in the app.
- `JAVA_API_SECRET_PREVIOUS` is not in the Blueprint. `sync: false` makes Render prompt for a value on creation, and the var is empty except during rotation. It is added in the dashboard during rotation (README already describes rotation). The app treats absent as empty. Flagged to the owner.
- `PORT` is not set in the Blueprint; Render injects it (default 10000) and the app follows it. `EXPOSE 8080` stays as documentation of the local default.
- Render terminates TLS; the service is plain HTTP inside. Custom domain `api.denotes.co.in` is added in the dashboard (Blueprints cannot be relied on for it here), with a CNAME to the `*.onrender.com` hostname Render shows. Render issues the certificate.
- 512 MB JVM: `-XX:MaxRAMPercentage=75` leaves about 128 MB for metaspace, threads, code cache and the OS, which is tight for Spring Boot plus the Mongo driver. Change to `-XX:MaxRAMPercentage=60 -XX:+UseSerialGC -XX:MaxMetaspaceSize=128m -Xss512k` (serial GC avoids per-core GC thread overhead on a small shared CPU). Heap about 307 MB.
- Atlas: Render has regional outbound IP ranges (dashboard, service, Connect > Outbound). Add all ranges for Singapore to Atlas Network Access, one entry each, with a comment. Never `0.0.0.0/0`. The ranges are shared by Render services in the region, so the JWT secret and Atlas credentials remain the actual protection; use a least-privilege Atlas DB user. TLS stays strict (no change to `MongoUriValidator`; do not add `tlsAllowInvalid*`). Ranges can change; recheck after Render notices.
- Starter plan does not sleep (free does), matches the owner's wish.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `render.yaml` | add | Blueprint above |
| `backend/src/main/resources/application.yml` | modify | `server.port: ${PORT:${SERVER_PORT:8080}}`; header comment says Render instead of ECS |
| `backend/Dockerfile` | modify | Remove `ENV SERVER_PORT=8080`; JVM flags for 512 MB; keep `EXPOSE 8080` and non-root user; no HEALTHCHECK (Render probes the path) |
| `backend/src/test/java/com/denotes/api/config/ServerPortTest.java` | add | Loads `application.yml` with `YamlPropertySourceLoader`, resolves with `PORT`, `SERVER_PORT`, neither; also asserts the Dockerfile has no `ENV SERVER_PORT` |
| `app/__tests__/render-blueprint.test.ts` | add | Reads `render.yaml`, asserts structure and secret hygiene (see test.md) |
| `app/__tests__/repo-exclusions.test.ts` | modify | Assert `.vercelignore` lists `render.yaml` |
| `.vercelignore` | modify | Add `render.yaml` |
| `backend/README.md` | modify | Render setup, Atlas allowlist, Vercel cut-over; `PORT` row in env table |
| `QUICK_START.md` | modify | Java backend section points to Render |
| `FEATURE_FLAGS.md` | modify | "deployed from `infra/`" becomes Render; deploy order |
| `.claude/skills/denotes-project/SKILL.md` | modify | Layout line: `render.yaml` current target; `infra/` later option |
| `infra/README.md` | modify | Banner: not the current target, kept as a later option |
| `infra/test/dockerfile.test.ts` | modify | Replace the `SERVER_PORT=8080` assertion (Dockerfile no longer sets it) with a no-`ENV SERVER_PORT` assertion; `infra/lib/api-stack.ts` already sets `SERVER_PORT` itself, so no stack change |

## Data Model
None.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| None changed. Health route used by Render: `GET /actuator/health/liveness` | No (existing) | none | `{"status":"UP"}` |

## UI
None.

## Feature Flag / Env
No new flags. New env var read by the app: `PORT` (injected by Render; optional locally, falls back to `SERVER_PORT` then 8080). Secrets set in Render dashboard: `MONGODB_URI`, `JAVA_API_SECRET`. On Vercel: `JAVA_API_URL=https://api.denotes.co.in`, the same `JAVA_API_SECRET`, optional `JAVA_API_TIMEOUT_MS`, then `JAVA_API_TOPICS=true`, redeploy, verify, then `JAVA_API_NOTES=true`. Deploy order unchanged (Java build with notes first). All documented in `backend/README.md` and `FEATURE_FLAGS.md`.
