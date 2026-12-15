# Tasks: java-common-flag

## Implementation Checklist
- [x] `lib/javaApi/config.ts`: add exported `JAVA_AREAS` registry (`topics`, `notes`, `dailyPractice` -> env names) and derive `JavaSlice` from it
- [x] `lib/javaApi/config.ts`: add `areaOn(envName)` implementing the truth table (exact `"true"` opt-in; unset/empty inherits `JAVA_API_ENABLED === "true"`; everything else off) plus a warn-once for unrecognised area values (name only)
- [x] `lib/javaApi/config.ts`: switch `getJavaApiConfig` to `areaOn`, replace the `warned` record with a Set, keep the URL/secret/timeout validation and the existing warning text
- [x] `lib/javaApi/config.ts`: add `isJavaAreaEnabled(area)`; keep `isJavaTopicsEnabled`, `isJavaNotesEnabled`, `isJavaDailyPracticeEnabled` as thin wrappers
- [x] `lib/javaApi/__tests__/config.test.ts`: add `JAVA_API_ENABLED` to the cleared env keys and a registry-driven truth-table block (see test.md); leave existing tests untouched
- [x] `app/__tests__/java-backend-docs.test.ts`: assert `JAVA_API_ENABLED` is documented and not `NEXT_PUBLIC_`
- [x] `FEATURE_FLAGS.md`: document `JAVA_API_ENABLED`, the truth table, emergency off, rollout and rollback order
- [x] `backend/README.md`: update Deploy on Render step 5/6 for the master flag; state that Java never reads it
- [x] `QUICK_START.md`: add `JAVA_API_ENABLED` to the "Optional: Java backend" paragraph
- [x] `.claude/skills/denotes-project/SKILL.md`: update the `lib/javaApi/*` line, env var list, and add the "new area = one registry entry, only after its Java endpoints are deployed" convention
- [x] Verify `render.yaml` needs no change (assert, do not edit)
- [x] `app/__tests__/java-roadmap.test.ts`: roadmap lists every exported action and every `app/api` route.ts (added per test.md #11)
- [x] Run `npx tsc --noEmit`, the Jest files touching `lib/javaApi` and the three `*.java.test.ts` files under `app/__tests__`

## Notes
- Order: registry and decision function first, then tests, then docs.
- Do not touch call sites in `app/actions.ts`, `app/daily-practice-actions.ts` or `lib/javaApi/client.ts`; signatures are unchanged.
- `roadmap.md` is already written by the spec stage; the developer must not edit it, and the reviewer checks it for the acceptance criterion on completeness (102 actions, 17 route files).
- Env values are read at call time; tests must set and delete `process.env` keys and must not cache.
