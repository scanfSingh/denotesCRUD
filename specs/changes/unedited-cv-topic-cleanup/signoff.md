# Signoff: unedited-cv-topic-cleanup

Generated: 2026-12-25T18:09:59Z
Branch: fix/unedited-cv-topic-cleanup (HEAD 71bbfc8)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All tasks ticked |
| 2 Spec conformance | pass | Matches design.md, including Impacted Files |
| 3 Acceptance criteria | pass | See below |
| 4 Safety and hygiene | pass | New action checks the session; no new env vars |
| 5 Jest | pass | 312 suites, 3673 tests |
| 6 Type-check and build | pass | tsc and npm run build exit 0 |

## Acceptance Criteria
Code paths: S = lib/jobReady/cvTopicStore.ts, T = lib/jobReady/__tests__/cvTopicStore.test.ts, U = app/profile/__tests__/CvSection.test.tsx.

- [x] Descendants deleted at any depth, both parent id forms, cycles terminate — `S:186-194` (T:177, T:195)
- [x] Kept CV topics and everything under them preserved — `S:188` (T:206)
- [x] Kept CV topic under a deleted parent becomes top-level — `S:199-201`, `S:234-239` (T:206)
- [x] Descendant notes deleted, both id forms — `S:228-230` (T:177, T:228)
- [x] Notes on deleted CV topics unattached — `S:227` (T:228)
- [x] Links and shares cleaned — `S:226`, `S:231-233` (T:240)
- [x] No tombstones — `S:214-261` writes none (T:240)
- [x] Subject kept or removed by both subjectId forms — `S:248-255` (T:269, T:157)
- [x] Reads and writes scoped to the user — `S:182-185`, `S:226-252`, `S:272` (T:240, T:279)
- [x] Result shape, CV-only counts, one reindex — `S:258-259` (T:157, T:177)
- [x] Nothing unedited: no topic, note or share write — `S:222` (T:168)
- [x] Dialog warning with counts matching the delete — `app/profile/CvSection.tsx:306-314`, `S:263-274` (U "warns with counts", "uses singular forms"; T:279)
- [x] Warning without numbers while loading or on failure — `app/profile/CvSection.tsx:308-310` (U "refetches on each selection", "warns without numbers")
- [x] Counts read-only, session required, numbers only — `app/job-ready-actions.ts:73-88` (app/__tests__/job-ready-actions.test.ts "getCvCleanupCounts"; T:279)

## Known issues
Tests mock Mongo, so query matching against a real database is not exercised.
