# Signoff: duplicate-topic-share

Generated: 2026-12-28T18:49:12Z
Branch: fix/duplicate-topic-share (8a0e6b3, against origin/main 3b52492)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | PASS | All lines in tasks.md ticked |
| 2 Spec conformance | PASS | Diff matches the Impacted Files and order in design.md |
| 3 Acceptance criteria | PASS | All 9 covered; only existing-test change is a fixture id |
| 4 Safety and hygiene | PASS | Session, ownership, friendship and user-existence checks keep the same conditions, now on normalised ids; report only calls `find`; no env changes |
| 5 Jest | PASS | 342 suites, 4006 tests |
| 6 tsc and build | PASS | Both exit 0 |

## Acceptance Criteria
- [x] Repeated id in one request stored once, first and repeat share: `lib/topics/shareIds.ts:6`, `app/actions.ts:1740`; test `app/__tests__/actions.shareTopics.test.ts:96`, `:102`
- [x] Re-share in upper or mixed case leaves the id once: `app/actions.ts:1825-1826`; test `:109`
- [x] Stored duplicate heals, other ids kept, new ones added: `app/actions.ts:1826`; test `:115`
- [x] Repeated friend id gives one share and one email: `app/actions.ts:1744`, `:1816`; test `:121`
- [x] Unowned or missing topic rejected, nothing written: `app/actions.ts:1790`; test `:145`
- [x] Invalid topic id rejected, nothing written: `app/actions.ts:1740-1743`; test `:154`, `lib/topics/__tests__/shareIds.test.ts`
- [x] Invalid recipient, own id, non-friend rejected: `app/actions.ts:1744-1752`, `:1778`; test `:164`
- [x] Email lists each topic once: `app/actions.ts:1853`; test `:129`
- [x] Read-only report with `--user`, ids only: `scripts/report-duplicate-shares.js:20`, `:51`, `:75`, `package.json`; test `scripts/__tests__/report-duplicate-shares.test.ts`. `main()` checked by reading, as test.md notes; not run against a database

## Known issues
The concurrent `shareTopics` race (two share documents, or one call overwriting the other) is out of scope by owner decision.
