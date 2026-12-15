# Design: java-common-flag

## Approach
Replace the three-key `SWITCH_ENV` map with a single exported registry, `JAVA_AREAS`, mapping each area key to its env var name. `JavaSlice` becomes `keyof typeof JAVA_AREAS`, the warn-once state becomes a `Set<JavaSlice>`, and one pure function decides whether an area is on from `process.env` at call time. `getJavaApiConfig(slice)` keeps its signature and its URL/secret/timeout validation; only the first line (the "is this area on" test) changes. The three `isJava*Enabled()` helpers stay as one-liners so no call site moves; a generic `isJavaAreaEnabled(area)` is added for future callers.

Adding a future area is: one entry in `JAVA_AREAS` (e.g. `subjects: "JAVA_API_SUBJECTS"`), one `isJavaSubjectsEnabled()` one-liner, one row in `FEATURE_FLAGS.md`. A test iterates `Object.entries(JAVA_AREAS)` so the truth table, the isolation property and the docs-drift check cover the new area with no test edit.

### Decision function
```
const MASTER_ENV = "JAVA_API_ENABLED";
function areaOn(envName: string): boolean {
  const own = process.env[envName];
  if (own === "true") return true;                 // explicit opt-in (today's behaviour)
  if (own === undefined || own === "") return process.env[MASTER_ENV] === "true"; // inherit
  return false;                                     // "false" and every unknown value: off
}
```
Then, unchanged: validate `JAVA_API_URL` (https, or http on localhost) and `JAVA_API_SECRET` (>= 32 bytes); if invalid, warn once per area and return null.

### Truth table (shared config valid)
| `JAVA_API_ENABLED` | area var | result |
| --- | --- | --- |
| unset / `false` / `1` / `TRUE` / `yes` / empty | unset or empty | off |
| `true` | unset or empty | ON |
| `true` | `true` | ON |
| `true` | `false` | off (emergency off) |
| `true` | `off`, `0`, `False`, `TRUE`, ` true`, any other text | off (fail safe) |
| unset / any non-`true` | `true` | ON (per-area opt-in, unchanged) |
| unset / any non-`true` | `false`, `1`, `TRUE`, any other text | off |

Unrecognised non-empty area values (anything except `true`/`false`) log one warning per area (name only, never the value or secret) so a typo is discoverable while still failing safe.

### Why not the suggested rule
`(M && A !== "false") || A === "true"` leaves an area ON when the operator types `JAVA_API_NOTES=off` during an incident. Switching a path off in an emergency must be robust to typos, and the owner required unknown values to fail safe to off. The final rule is identical for every deployment that exists today and for the documented values `true`/`false`/unset.

### Warn-once behaviour
Keep one warning per area for invalid shared config, with the same message prefix (`<ENV_NAME> is on but JAVA_API_URL or JAVA_API_SECRET is missing or invalid; using Mongo`) so existing assertions keep passing. With the master on and no valid config, every area warns once (not once per call). Add one separate warn-once for an unrecognised area value.

### Rollback / rollout notes (for docs)
- Go all-in: set `JAVA_API_ENABLED=true` on Vercel and redeploy (after the Java build with every area's routes is live: the documented deploy-order rule now applies to the master flag as well, because it turns on every registered area at once).
- Emergency off for one area: `JAVA_API_<AREA>=false`, redeploy. Everything off: unset or set `JAVA_API_ENABLED=false` (areas with their own `=true` stay on until that var is also removed; call this out).
- Because the master turns on every registered area, a new area must not be added to the registry until its Java endpoints are deployed; otherwise merging it would flip it on in any deployment that already has the master on. Document this in the "adding an area" note and in the roadmap per-slice checklist.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `lib/javaApi/config.ts` | modify | `JAVA_AREAS` registry, `JavaSlice` derived, `areaOn`, warn-once Set, `isJavaAreaEnabled`; helpers unchanged |
| `lib/javaApi/__tests__/config.test.ts` | modify | add `JAVA_API_ENABLED` to the cleared keys, truth-table block, registry-driven tests, docs drift test |
| `app/__tests__/java-backend-docs.test.ts` | modify | assert `JAVA_API_ENABLED` documented, not a NEXT_PUBLIC name |
| `FEATURE_FLAGS.md` | modify | server-only switches section: master var, truth table, emergency off, rollout order |
| `backend/README.md` | modify | deploy/rollback steps use the master flag; note Java never reads it |
| `QUICK_START.md` | modify | "Optional: Java backend" paragraph adds `JAVA_API_ENABLED` |
| `.claude/skills/denotes-project/SKILL.md` | modify | `lib/javaApi/*` layout line and env var list; "adding an area" convention |
| `specs/changes/java-common-flag/roadmap.md` | add | migration roadmap (deliverable of part 2) |
| `render.yaml` | none | Java does not read these switches; the Blueprint stays as is |

## Data Model
None.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| None added or changed. `getJavaApiConfig`, `isJavaTopicsEnabled`, `isJavaNotesEnabled`, `isJavaDailyPracticeEnabled` keep their signatures | n/a | n/a | n/a |

## UI
None.

## Feature Flag / Env
- New server-only env var `JAVA_API_ENABLED` (Vercel / `.env.local`). Not `NEXT_PUBLIC_*`, not in `lib/featureFlags.ts`, not in the admin flag page (same reasoning as the existing switches: infrastructure routing, never sent to the browser, rollback by redeploy).
- Existing `JAVA_API_TOPICS`, `JAVA_API_NOTES`, `JAVA_API_DAILY_PRACTICE` gain the `false` emergency-off meaning; `true` unchanged.
- `JAVA_API_URL`, `JAVA_API_SECRET`, `JAVA_API_TIMEOUT_MS` unchanged.
- No Render env var changes.
