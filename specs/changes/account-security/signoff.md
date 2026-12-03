# Signoff: account-security

Generated: 2026-12-03T14:21:22Z
Branch: feature/account-security

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All 15 tasks ticked |
| 2 Spec conformance | pass | See isEmailConfigured note below |
| 3 Acceptance criteria | pass | Code and tests found for each; docs read |
| 4 Safety and hygiene | pass | No secrets, no console.log, hard-coded address gone from source |
| 5 Jest | pass | 205 suites, 2248 tests |
| 6 tsc and build | pass | Both exit 0 |

## Acceptance Criteria
- [x] Unverified sign-in blocked (EmailNotVerifiedError) - lib/auth.ts authorize; app/login/page.tsx
- [x] Generic errors preserved, resend button and generic message - app/login/page.tsx, app/actions.ts resendVerificationEmail
- [x] Rate limit hashed per IP and email - lib/security/authRateLimit.ts, app/actions.ts
- [x] Google squatter replacement, verified linking kept - lib/auth.ts signIn callback
- [x] CSP and other headers, unsafe-eval dev only - next.config.js
- [x] Resend branch, sender resolution, no default address, safe logs - lib/email.ts
- [x] Docs: QUICK_START.md, SECURITY_NOTES.md, SKILL.md, LAUNCH_PLAN.md

## Known issues
- isEmailConfigured() now also returns true when RESEND_API_KEY is set. This is not in tasks.md or design.md Impacted Files, but it is required: app/invite-actions.ts:226 only sends invite email when isEmailConfigured() is true, so a Resend-only deployment would silently never send invites. Accepted as spec-consistent. Minor gap: no unit test covers the RESEND_API_KEY case (lib/__tests__/email.invite.test.ts only covers SMTP vars). Recommend adding one.
- Real-browser CSP behaviour and Resend DNS/delivery are manual owner checks (per test.md Notes).
