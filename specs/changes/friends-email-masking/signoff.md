# Signoff: friends-email-masking

Generated: 2026-11-29T10:11:16Z
Branch: fix/friends-email-masking

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All 24 tasks ticked |
| 2 Spec conformance | pass | maskToken in lib/privacy/publicUser.ts matches design; no hallucinated imports |
| 3 Acceptance criteria | pass | Leading-@ regression fixed and tested |
| 4 Safety & hygiene | pass | No raw .email additions or console.log in the diff; getAllUsers removed |
| 5 Jest | pass | 139 suites, 1738 tests |
| 6 tsc + build | pass | Both exit 0 |

## Verification this attempt
- Probes: all leading-@ variants, punctuation-adjacent, comma/semicolon chains, NBSP, U+FEFF, U+3000, U+2028, ZWSP-joined emails. No full email survives, and the old regex finds no match lacking "***".
- Property run: 300k random strings over an @/whitespace/Unicode alphabet, 0 leaks.
- Timing at about 1M chars (a@ repeat, @ only, a@b repeat, x@y@ repeat, single huge token, ZWSP-joined, 200k-email chain): 30-155 ms, linear.
- Full-width "＠" is left untouched. It is not an email separator and not matched by the old regex, so this is acceptable.
- ZWSP (U+200B) is not JS whitespace. Emails joined by it form one token and are masked as a single span, so nothing leaks.

## Acceptance Criteria
- [x] Masking helper and format — lib/privacy/maskEmail.ts
- [x] No other-user full email from actions, names sanitised on read and write — lib/privacy/publicUser.ts (maskToken, sanitizeStoredName, toPublicUser), app/actions.ts
- [x] UI shows masked email only — app/components/MaskedEmail.tsx, app/friends/page.tsx
- [x] getAllUsers removed; the test asserts it is undefined

## Known issues
None. Observed behaviour: `(@a@b.com)` becomes `(***@b***.com)`, which is over-masking and safe.
