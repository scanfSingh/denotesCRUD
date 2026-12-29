# Test Plan: first-ten-minutes

Write the failing test first. Each test title starts with its criterion, for example `AC-1.3 shows the create-account form first`. No real mail, Google, database or AI. Time limits use fake timers. `after` from `next/server` is mocked and keeps its callback, so a test can check the reply before running it.

## Files
Owner A: `returnPath` = `lib/security/__tests__/returnPath.test.ts` (new); `signup` = `app/__tests__/actions.signup-result.test.ts` (new); `limits` = `app/__tests__/actions.signup-limits.test.ts`; `invite` = `app/__tests__/actions.register-invite.test.ts`; `resend` = `app/__tests__/resendVerification.test.ts`; `mail` = `lib/__tests__/email.accountExists.test.ts` (new); `start` = `app/api/interview/__tests__/start-analytics.test.ts` (new); `events` = `app/__tests__/analytics-instrumentation.test.ts`; `funnel` = `lib/analytics/__tests__/funnel.test.ts`; `lastLogin` = `lib/__tests__/auth.lastLogin.test.ts` (new).

Owner B: `mode` = `page.mode.test.tsx` (new), `inboxPage` = `page.inbox.test.tsx` (new), `invitePage`, `session`, `unverified` = the existing `page.*.test.tsx`, `inbox` = `InboxScreen.test.tsx` (new), all in `app/login/__tests__/`; `banner` = `app/components/__tests__/EmailVerificationBanner.test.tsx` (new); `guest`, `card`, `summary`, `upload`, `homeData` = `GuestHome.test.tsx`, `JobReadyCard.test.tsx`, `ReadinessSummary.test.tsx`, `useCvUpload.test.ts`, `useHomeData.readiness.test.ts` in `app/components/home/__tests__/`; `refresh` = `JobReadyCard.refresh.test.tsx` there (new; real `useCvUpload` and `useHomeData`, mocked `fetch` and actions); `home` = `app/__tests__/home-page.test.tsx`; `landing`, `nav` = `MockInterviewLanding.test.tsx`, `Navigation.test.tsx` in `app/components/__tests__/`; `cv` = `app/profile/__tests__/CvSection.test.tsx`; `funnelUi`, `users` = `FunnelSection.test.tsx`, `UsersClient.test.tsx` in `app/admin/__tests__/`.

## Coverage Map
| AC | Behaviour to assert | Test file |
| - | - | - |
| 1.1 | Exact `href` of every named button | `guest`, `home`, `landing` |
| 1.2 | "Sign in" and "Login" links; `/login` with no, empty and unknown mode | `guest`, `landing`, `nav`, `mode` |
| 1.3 | The first render has the create-account heading (check right after `render`, no wait); one click each way; a changed URL shows sign-in with empty fields; `replaceState` gets the right query, without `verified` and `error` | `mode` |
| 1.4 | Invite with both modes; passed to sign-up, sign-in and Google; malformed invite with `mode=signup` opens create account without the note | `invitePage`, `mode` |
| 1.5 | Return address used by password, Google and the signed-in redirect; kept after switching and after the inbox | `mode`, `inboxPage`, `landing` |
| 1.6 | Table of AC-1.6, plus encoded forms, exactly 512 and 513 characters, `/apix` kept | `returnPath` |
| 1.7 | `push("/")`; Google called with exactly `("google", { callbackUrl: "/" })` | `invitePage`, `session` |
| 2.1 | Upload to done: one readiness request, then the figures, no reload; the same after Replace CV with an equal done count and with an upload reply that is already done; old figures absent in every state in between | `refresh` |
| 2.2 | Loaded as done: no readiness request | `refresh` |
| 2.3 | Visible "Preparing your readiness summary..." and the same text in the status line | `summary`, `card` |
| 2.4 | Rejected; 14.9 s and 15 s; Retry makes one request and touches no other section; a late answer replaces the message | `homeData`, `refresh` |
| 2.5 | Server error, network error and 429 after the first batch: no progress bar, message, saved line, "Try again" continues | `upload`, `card` |
| 2.6 | Just before and at 3 minutes; a change of done or failed restarts the time; a request that never answers; a late reply changes nothing; retry calls the generate route; an upload that never answers gives the connection error | `upload`, `card` |
| 2.7 | Flag off or no CV topics: "CV topics ready" and no request; partial and plan failed unchanged; Profile uploads, resumes, shows errors and allows Replace CV when stopped | `card`, `refresh`, `cv` |
| 3.1 | Both headings, address, all texts and buttons; focus on the heading | `inbox`, `inboxPage` |
| 3.2 | Sent text; no claim of arrival | `inbox` |
| 3.3 | Helper returns false, and throws: `emailSent: false`, account kept; not-sent screen without sent wording | `signup`, `inbox` |
| 3.4 | New, unconfirmed, confirmed with password, confirmed with Google only: results deeply equal, for a good and for a failed send | `signup` |
| 3.5 | Right email per case; confirmed document deeply equal before and after, also with an invite. Email: subject, both links in HTML and text, no verification link, no name | `signup`, `invite`, `mail` |
| 3.6 | One hash and one send in all four cases; also after an 11000 error | `signup` |
| 3.7 | Refused: no lookup, hash or mail (existing tests stay); database error gives the form error; rejected sign-up and resend calls enable the button again, and values stay | `limits`, `signup`, `inboxPage`, `inbox` |
| 3.8 | Existing limits; disabled while running; limited text, screen still usable | `resend`, `inbox` |
| 3.9 | Same reply for all addresses, before the callback runs; still the same when lookup, save or send fails; the callback never rejects; sends only for unconfirmed. Text shown on login, inbox and banner | `resend`, `unverified`, `inbox`, `banner` |
| 3.11 | No address in `replaceState`, `push` or logger calls; "Use a different email" keeps the address and clears the password; `mode=signup` stays in the URL | `inboxPage`, `signup` |
| 3.12 | Resend offered for `email_not_verified` | `unverified` |
| 4.1 | Recorded after a save, also when the limit or the AI then fails; not for the saved CV, a file that is too large or unreadable, or a failed save | `start`, `events` |
| 4.2 | Same user and event name as home, so the upsert counts once (`events.test.ts` covers the upsert); a recording that never settles does not hold up the start | `start` |
| 4.3 | Each read failing alone gives `failed`, one log entry; the section shows the text and no table | `funnel`, `funnelUi` |
| 4.4 | No activity gives zeros without `failed`; off is unchanged | `funnel`, `funnelUi` |
| 4.6 | Password, existing Google, first Google and replaced Google account: the right `_id` gets the time; wrong password, unconfirmed and refused Google schedule nothing; the `jwt` and `session` callbacks schedule nothing | `lastLogin` |
| 4.7 | Both methods: `after` throws, the save rejects, the save never settles: the event returns and nothing throws | `lastLogin` |
| 4.8 | Date, missing, invalid; no "Never" | `users` |

## Existing tests that change
| File | Why |
| - | - |
| `limits`, `events`, `invite` | Sign-up now replies `{ success: true, emailSent }`. A confirmed account gets the same reply instead of "User already exists". Mocks gain `sendAccountExistsEmail` |
| `events` | The interview start route is now expected to record `cv_uploaded`; the other interview files are still not |
| `resend` | New reply text; the work runs in the `after` callback |
| `funnel` | A failed read gives `failed` instead of zeros |
| `guest`, `home`, `landing` | Sign-up links carry `mode=signup`; the check that no link contains "signup" goes. Sign-in links on the landing page carry `next` |
| `invitePage` | With invites off, `mode=signup` now opens create account directly, so the test no longer clicks the switch |
| `users` | "Never" becomes "Not recorded" |

Everything else in these files stays as strict as before.

## Browser check (C2)
Production build, throwaway database, no mail settings (so every send fails), at 390 px and desktop:
1. "Get started" opens create account with no flash of sign-in; switch, Back, reload, and "Login" in the navigation.
2. Sign up: the not-sent screen, resend, "Use a different email", "Sign in"; keyboard only once.
3. Upload a CV with an AI stand-in: progress, preparing, summary without a reload; then Replace CV.
4. Admin overview and user details after a password sign-in.

Not possible here, for the owner after release: one real sign-up email and one Google sign-in. A screen reader check is open.
