# Test Plan: friend-invites (OUTLINE)

Planned coverage, one test file per area:
- lib/invites/__tests__/token.test.ts: tokens are unguessable (length, uniqueness), only the hash is stored, and expiry is computed.
- lib/__tests__/email.invite.test.ts: `sendFriendInviteEmail` escapes inviter name and message (XSS payload), and the link is built from the base URL.
- app/__tests__/invite-actions.test.ts: auth required; dedupe; 10 per 24h cap; existing user gives a request and the response JSON has no email; revoke; expired and revoked tokens rejected; logs contain no email or token.
- Signup hooks tests: the verify-email route and Google `signIn` create a pending request exactly once.
- app/invite/__tests__/page.test.tsx: valid token redirects to login, invalid or expired shows a message.
- app/friends/__tests__/page.invite.test.tsx: zero results show "Invite them", the flag hides it, and the copy-link button copies the URL.

Not unit-testable: the full OAuth round-trip and real SMTP delivery (reviewer records these as gaps).
