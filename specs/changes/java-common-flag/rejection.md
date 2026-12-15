# Rejection: java-common-flag

Gates: 1 PASS, 2 PASS, 3 FAIL, 4 PASS, 5 PASS (303 suites / 3444 tests), 6 PASS (tsc 0, build 0).

Verified OK: truth table in `lib/javaApi/config.ts:26-37` matches proposal exactly (exact "true" opt-in, unset/empty inherits master, everything else off); invalid URL/secret with master on gives null per area with one warning (name only, no values); unknown-value warning prints name only; existing client and slice tests unmodified; roadmap inventory is 102 actions and 17 routes, and the completeness test would fail on a new unlisted action or route.

## Gate 3 (docs conform to the implemented rule, and docs test is not registry-driven)

1. `FEATURE_FLAGS.md` rollback line (around line 166): "To roll back: unset `JAVA_API_TOPICS` / `JAVA_API_NOTES` / `JAVA_API_DAILY_PRACTICE` (or set to `false`) and redeploy." With `JAVA_API_ENABLED=true` set, unsetting an area var leaves the area ON (it inherits the master). Only `false` rolls back. Fix: rewrite so that with the master on the rollback is `=false` per area or unsetting/`false` on `JAVA_API_ENABLED` (noting areas with their own `=true` stay on).
2. The per-area rows in the same table (`JAVA_API_TOPICS`, `JAVA_API_NOTES`, `JAVA_API_DAILY_PRACTICE`) still say "Anything else is off". That is wrong for unset/empty, which inherits the master. Fix: say `true` = on, `false` = off even with the master on, unset/empty = follows `JAVA_API_ENABLED`, other values = off with a warning.
3. test.md #10 and design.md call for a docs check driven by `JAVA_AREAS` (every registry env name appears in `FEATURE_FLAGS.md`). `app/__tests__/java-backend-docs.test.ts` and `lib/javaApi/__tests__/config.test.ts` only use hard-coded names, so a new registry entry would not be caught. Fix: in `app/__tests__/java-backend-docs.test.ts` add a test that iterates `Object.values(JAVA_AREAS)` and expects `FEATURE_FLAGS.md` to contain each.

## Minor (not blocking by itself, fix while there)
- No test asserts the unrecognised-area-value warning is logged once and contains no value. Add one in the master-switch block of `lib/javaApi/__tests__/config.test.ts` (use `jest.isolateModules` as the validation test does; assert the call count is 1 and the message excludes the value).
