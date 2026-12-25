# Rejection: unedited-cv-topic-cleanup

Generated: 2026-12-25T18:08:05Z
Branch: fix/unedited-cv-topic-cleanup (HEAD 5c37dc0)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All tasks ticked |
| 2 Spec conformance | pass | |
| 3 Acceptance criteria | pass | Code and tests found for each criterion |
| 4 Safety and hygiene | pass | |
| 5 Jest | FAIL | 1 failed, 3672 passed (312 suites) |
| 6 Type-check and build | pass | tsc and npm run build exit 0 (run at the caller's request despite the Gate 5 failure) |

## Failures

### Gate 5: app/__tests__/java-roadmap.test.ts:26
"java migration roadmap completeness > lists every exported server action"

    Expected  Array []
    Received  Array [ "job-ready-actions.ts:getCvCleanupCounts" ]

The new action `getCvCleanupCounts` (app/job-ready-actions.ts) is not listed in
specs/changes/java-common-flag/roadmap.md, which must name every exported server action.

Fix:
1. roadmap.md:74: add `getCvCleanupCounts` to the `app/job-ready-actions.ts` row and change (7) to (8).
2. Update the counts: roadmap.md:60 "(57)" to (58); roadmap.md:7 "102" to 103, "57 in the 14" to 58, "Remaining: 78" to 79; in the "Check:" sum below table 1.2, the job-ready term 7 to 8 and the total 102 to 103.
3. roadmap.md:173 (slice S7): add `getCvCleanupCounts` to the Actions list and change "(7 actions)" to (8).
4. Add the roadmap file to Impacted Files in this change's design.md.
5. Do not change or weaken the test. Re-run `npx jest --forceExit`.
