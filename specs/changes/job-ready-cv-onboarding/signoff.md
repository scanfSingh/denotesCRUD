# Signoff: job-ready-cv-onboarding

Generated: 2026-11-28T15:28:28Z
Branch: feature/job-ready-cv-onboarding (attempt 2, uncommitted changes vs main)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All tasks ticked |
| 2 Spec conformance | pass | Delete dialog a11y fixed in app/profile/CvSection.tsx |
| 3 Acceptance criteria | pass | Previously-failing keyboard behaviour now covered by tests in app/profile/__tests__/CvSection.test.tsx (focus on open, Escape, focus return, no Escape while deleting, Tab wrap) |
| 4 Safety & hygiene | pass | Upsert and per-item insert stay userId-scoped; notes still escaped via notesToHtml |
| 5 Jest | pass | 95 suites, 845 tests |
| 6 tsc + build | pass | tsc exit 0, npm run build exit 0 |

## Acceptance Criteria
All criteria from proposal.md verified in attempt 1 and unchanged except the following re-verified:
- [x] Delete-CV dialog keyboard operable (focus, Escape, Tab wrap, focus return) - app/profile/CvSection.tsx:55-95
- [x] Re-upload never creates a second "From my CV" subject - lib/jobReady/cvTopicStore.ts:24-47 (atomic upsert on {userId, source:"cv"}, oldest match returned)
- [x] Partial progress kept, retry resumes unfinished topics - lib/jobReady/generation.ts (per-item persistence, one reindex per batch)

## Known issues
- keydown listener is attached only while the dialog is open and removed on close/unmount (effect cleanup).
- Without a unique index on subjects {userId, source}, a race could still create two subjects, but all callers resolve to the oldest. Unique partial indexes are not auto-created (as before).
- insertCvTopicsBatch (lib/jobReady/cvTopicStore.ts:125) is now unused in production code and only exercised by its own tests. Non-blocking; recommend removing it and its tests in a follow-up.
