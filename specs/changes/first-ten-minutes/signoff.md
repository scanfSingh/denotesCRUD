# Signoff: first-ten-minutes

Generated: 2026-12-29T21:37:14Z
Branch: feature/first-ten-minutes (HEAD fbafe68, base 4018749)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | A1 to A9, B1 to B12, C1 and C2 ticked, with code in the diff |
| 2 Spec conformance | ✅ | Contracts, texts and data match design.md. Every changed file is in Impacted Files or test.md |
| 3 Acceptance criteria | ✅ | See below. No test deleted or skipped; changed expectations are the ones test.md names |
| 4 Safety and hygiene | ✅ | No secrets, debug output, new dependency or environment variable. Sign-up and resend are public by design and keep their limits |
| 5 Jest | ✅ | 388 suites, 5164 tests passed, run by the reviewer on this HEAD as two shards instead of one command |
| 6 tsc and build | ✅ | Both exit 0, run by the reviewer on this HEAD |

## Acceptance Criteria
Test names are the short names in test.md.

- [x] AC-1.1 Sign-up links — `app/components/home/GuestHome.tsx:69`, `app/components/mockInterview/MockInterviewLanding.tsx:40`; `guest`, `home`, `landing`
- [x] AC-1.2 Sign-in links and default form — `app/login/page.tsx:39`, `app/components/Navigation.tsx:305`; `guest`, `landing`, `nav`, `mode`
- [x] AC-1.3 First form, switching, followed links — `app/login/page.tsx:41`, `:107`, `:113`; `mode`
- [x] AC-1.4 Invites — `app/login/page.tsx:90`, `:150`, `:239`, `:253`; `invitePage`, `mode`
- [x] AC-1.5 Return address — `app/login/page.tsx:155`, `:244`, `:564`; `mode`, `inboxPage`, `landing`
- [x] AC-1.6 Accepted addresses — `lib/security/returnPath.ts:10`; `returnPath`
- [x] AC-1.7 Defaults without a return address — `app/login/page.tsx:92`; `invitePage`, `session`
- [x] AC-2.1 Refresh after a run — `app/components/home/JobReadyCard.tsx:56`, `app/components/home/useCvUpload.ts:135`; `refresh`, `upload`
- [x] AC-2.2 No extra request — `app/components/home/useCvUpload.ts:137`; `refresh`, `upload`
- [x] AC-2.3 Visible and announced waiting text — `app/components/home/ReadinessSummary.tsx:68`, `app/components/home/JobReadyCard.tsx:329`; `summary`, `refresh`
- [x] AC-2.4 Failure, 15 seconds, Retry, late answer — `app/components/home/useHomeData.ts:96`, `app/components/home/ReadinessSummary.tsx:92`; `homeData`, `refresh`
- [x] AC-2.5 Error part-way — `app/components/home/cvStopped.ts:13`, `app/components/home/JobReadyCard.tsx:188`; `upload`, `card`
- [x] AC-2.6 Three minutes without progress — `app/components/home/useCvUpload.ts:79`; `upload`, `refresh`
- [x] AC-2.7 Other states and Profile — `app/components/home/JobReadyCard.tsx:227`, `:265`, `app/profile/CvSection.tsx:136`; `card`, `refresh`, `cv`
- [x] AC-3.1 Inbox screen — `app/login/page.tsx:291`, `app/login/InboxScreen.tsx:82`; `inbox`, `inboxPage`
- [x] AC-3.2 Sent text — `app/login/InboxScreen.tsx:123`; `inbox`
- [x] AC-3.3 Not-sent text, account kept — `app/login/InboxScreen.tsx:125`, `app/actions.ts:146`; `signup`, `inbox`
- [x] AC-3.4 Equal results — `app/actions.ts:206`, `:212`, `:220`; `signup`
- [x] AC-3.5 Right email, confirmed account unchanged — `app/actions.ts:211`, `lib/email.ts:444`; `signup`, `invite`, `mail`
- [x] AC-3.6 One hash and one send — `app/actions.ts:172`; `signup`
- [x] AC-3.7 Refused, failed and rejected calls — `app/actions.ts:170`, `app/login/page.tsx:225`, `:262`; `limits`, `signup`, `inboxPage`, `inbox`
- [x] AC-3.8 Resend limits and button — `app/actions.ts:238`, `app/login/InboxScreen.tsx:146`; `resend`, `inbox`
- [x] AC-3.9 Same resend reply everywhere — `app/actions.ts:240`, `app/components/EmailVerificationBanner.tsx:34`; `resend`, `unverified`, `inbox`, `banner`
- [x] AC-3.11 No address in the URL or logs; "Use a different email" — `app/login/page.tsx:260`, `:296`; `inboxPage`, `signup`
- [x] AC-3.12 Resend at sign-in — `app/login/page.tsx:229`; `unverified`
- [x] AC-4.1 CV recorded at interview start — `app/api/interview/start/route.ts:100`; `start`, `events`
- [x] AC-4.2 Counted once, never holds up the start — `app/api/interview/start/route.ts:100`; `start`, `events.test.ts`
- [x] AC-4.3 Failed funnel — `lib/analytics/funnel.ts:134`, `app/admin/components/FunnelSection.tsx:16`; `funnel`, `funnelUi`
- [x] AC-4.4 Zero and off — `lib/analytics/funnel.ts:85`, `app/admin/components/FunnelSection.tsx:14`; `funnel`, `funnelUi`
- [x] AC-4.6 Last login saved — `lib/auth.ts:35`, `:229`; `lastLogin`
- [x] AC-4.7 Never holds up sign-in — `lib/auth.ts:38`; `lastLogin`
- [x] AC-4.8 Date or "Not recorded" — `app/admin/components/UserDetailsPanel.tsx:18`; `users`

## Known issues
No blocking findings.

Not tested:
- Real email delivery and a real Google sign-in. The owner checks one of each after release.
- A screen reader.
- The three-minute stop, the verification banner and the Profile CV section in a browser; Jest covers them. The other browser checks were run before this review and not repeated by the reviewer.

Accepted in design.md: a retried readiness request waits for the one before it; two simultaneous first sign-ups behave as before; work after the reply can be cut off by the platform's time limit.
