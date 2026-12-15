# Signoff: java-common-flag

Generated: 2026-12-15
Branch: feature/java-common-flag (attempt 2)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | PASS | no unticked tasks |
| 2 Spec conformance | PASS | |
| 3 Acceptance criteria | PASS | all attempt-1 rejection items resolved (see below) |
| 4 Safety & hygiene | PASS | warnings log env var name only; no console.log |
| 5 Jest | PASS | 303 suites / 3446 tests |
| 6 tsc + build | PASS | both exit 0 |

## Rejection items resolved
- FEATURE_FLAGS.md rollback line (166) now: with master on, set area var to `false`; unsetting leaves it on.
- FEATURE_FLAGS.md per-area rows (150-152) now state true/false/unset-inherits/other-off-with-warning.
- app/__tests__/java-backend-docs.test.ts iterates `Object.values(JAVA_AREAS)` against FEATURE_FLAGS.md.
- lib/javaApi/__tests__/config.test.ts:198 asserts unrecognised value warns once, name only.
- Docs consistent with truth table: FEATURE_FLAGS.md:149-166, backend/README.md:38-39, QUICK_START.md:95, SKILL.md:31,46.

## Acceptance Criteria
- [x] Truth table, validation, registry, helpers: `lib/javaApi/config.ts:12-80`, tests in `lib/javaApi/__tests__/config.test.ts`
- [x] Not in featureFlags / not NEXT_PUBLIC: `config.test.ts` (client-visible flag test), docs test
- [x] Docs document master, truth table, emergency off: see above
- [x] roadmap completeness: `app/__tests__/java-roadmap.test.ts`
- [x] Existing Java routing suites unchanged and passing

## Known issues
None.
