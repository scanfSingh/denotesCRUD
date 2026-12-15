# Test Plan: java-render-deploy

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | One docker web service with the two paths | Exactly one `- type:` entry; `type: web`, `runtime: docker`, `dockerfilePath: ./backend/Dockerfile`, `dockerContext: ./backend`; both paths exist on disk (`backend/Dockerfile`, `backend/`) | app/__tests__/render-blueprint.test.ts | none (node env, reads files) |
| 2 | Health, plan, region, deploy, filter | `healthCheckPath` is `/actuator/health/liveness` and that route exists in `application.yml` exposure; `plan: starter`, `region: singapore`, `autoDeploy: true`, `branch: main`; `buildFilter` paths are exactly `backend/**` | app/__tests__/render-blueprint.test.ts | none |
| 3 | Secrets use sync:false | `MONGODB_URI` and `JAVA_API_SECRET` entries have `sync: false` and no `value`; every env key matching `/SECRET\|URI\|PASSWORD\|TOKEN\|KEY/` has `sync: false` (except the non-secret allowlist `JAVA_API_AUDIENCE`, `JAVA_API_ISSUER`) | app/__tests__/render-blueprint.test.ts | none |
| 4 | No secret-looking values | No `mongodb://` or `mongodb+srv://`, no `://user:pass@`, no 32+ char base64/hex-like strings, no `0.0.0.0/0` anywhere in the file | app/__tests__/render-blueprint.test.ts | none |
| 5 | Non-secret config inline | `JAVA_API_AUDIENCE=denotes-java-api`, `JAVA_API_ISSUER=denotes-web`, `LOG_LEVEL=INFO` have values | app/__tests__/render-blueprint.test.ts | none |
| 6 | PORT binding | `application.yml` resolves `server.port` to 10000 with `PORT=10000`; to 9090 with only `SERVER_PORT=9090`; to 8080 with neither; PORT wins over SERVER_PORT | backend/src/test/java/com/denotes/api/config/ServerPortTest.java | None (YamlPropertySourceLoader + MapPropertySource; no Spring context) |
| 7 | Dockerfile suits Render | Dockerfile has no `ENV SERVER_PORT` line, still has `EXPOSE 8080`, `USER app`, and a `-XX:MaxRAMPercentage` value <= 65 | backend/.../config/ServerPortTest.java | none (reads `Dockerfile`) |
| 8 | Docs updated | README contains `api.denotes.co.in`, `0.0.0.0/0` warning, and no stale "current target" AWS claims | not unit-testable; reviewer reads docs | n/a |
| 9 | Vercel exclusion | `.vercelignore` contains `render.yaml` | app/__tests__/repo-exclusions.test.ts | none |
| 10 | Suites pass | `npm test` and `./gradlew test` green | n/a (reviewer runs) | n/a |

## Notes
- The Blueprint test uses no new dependency. `js-yaml` exists only as a transitive dependency of Jest tooling and is not declared in `package.json`, so the test does not import it. It uses a small line-based reader that is valid for the fixed, flat layout of `render.yaml`; this is why the Blueprint must stay minimal (no anchors, no multi-line scalars). If the owner prefers a real parser, add `js-yaml` as a devDependency (requires approval).
- The test is `@jest-environment node` and sits in `app/__tests__/` beside `repo-exclusions.test.ts`; `render.yaml` is root-level and is not matched by the `backend`/`infra` Jest ignores, so it is consistent with existing exclusions.
- Not testable here: Render accepting the Blueprint, deploy success, Atlas allowlist, DNS and certificate, and 512 MB memory behaviour. These are owner verification steps (README checklist). Render docs could not be checked from the sandbox, so field validity is confirmed by the dashboard's Blueprint validation.
- Docs criteria (8) are recorded by the reviewer as an explicit test gap.
