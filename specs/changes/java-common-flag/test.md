# Test Plan: java-common-flag

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Nothing set: all three off | with valid URL/secret and no switches, the three helpers return false | lib/javaApi/__tests__/config.test.ts | `@/lib/logger` |
| 2 | Master on enables all | `JAVA_API_ENABLED=true` + valid config: each helper true; `getJavaApiConfig(slice)` equals `{baseUrl, secret, timeoutMs:5000}` for every registry key | lib/javaApi/__tests__/config.test.ts | `@/lib/logger` |
| 3 | Emergency off isolates one area | master on + `JAVA_API_NOTES=false`: notes false, topics and dailyPractice true; repeated for each registry key (loop) | lib/javaApi/__tests__/config.test.ts | `@/lib/logger` |
| 4 | Per-area opt-in unchanged | master unset or `false` + `JAVA_API_TOPICS=true`: topics true, others false; loop over registry | lib/javaApi/__tests__/config.test.ts | `@/lib/logger` |
| 5 | Unknown area values fail safe | master on + area in `["off","0","False","TRUE"," true","yes","1"]`: that area false, others true | lib/javaApi/__tests__/config.test.ts | `@/lib/logger` |
| 6 | Master must be exactly "true" | master in `["1","TRUE","yes","false",""," true"]` with no area vars: all false | lib/javaApi/__tests__/config.test.ts | `@/lib/logger` |
| 7 | Master does not bypass validation | master on + short secret / bad url / http non-localhost: every area null; one warn per area across repeated calls; warn args never contain the secret | lib/javaApi/__tests__/config.test.ts | `@/lib/logger` (assert `warn` calls) |
| 8 | Registry-driven | test builds its cases from `JAVA_AREAS`; asserts `JAVA_AREAS` has `topics`, `notes`, `dailyPractice` with the current env names and every value starts with `JAVA_API_` | lib/javaApi/__tests__/config.test.ts | none |
| 9 | Not a client-visible flag | `lib/featureFlags.ts` does not contain `JAVA_API_ENABLED` or `NEXT_PUBLIC_JAVA_API`; no `lib/javaApi` import in `app/components` or `app/profile` (existing walk kept) | lib/javaApi/__tests__/config.test.ts | fs |
| 10 | Docs | `FEATURE_FLAGS.md`, `QUICK_START.md`, `backend/README.md`, SKILL.md contain `JAVA_API_ENABLED`; `FEATURE_FLAGS.md` contains every `JAVA_AREAS` env name | app/__tests__/java-backend-docs.test.ts | fs |
| 11 | roadmap completeness | every exported async function name found in `app/actions.ts` and `app/*-actions.ts`, and every `route.ts` path under `app/api`, appears in `roadmap.md` | app/__tests__/java-roadmap.test.ts | fs |
| 12 | Existing routing suites unchanged | `topic-actions.java.test.ts`, `note-actions.java.test.ts`, `daily-practice-actions.java.test.ts`, `client.test.ts` pass with no edits | existing files | existing mocks |

## Notes
- Criterion "Adding an area is one registry entry" is verified by reading `config.ts` (reviewer) plus case 8; adding a hypothetical entry in a test is not possible without mutating the module, so it stays a read check.
- Case 11 guards against the inventory drifting when a new action is added later; it extracts names with a regex over the source files (no TS parsing).
- No criterion is visual; there is no UI change.
