# Proposal: dependency-security-updates

## Problem Statement
At commit dd3fa0d, `npm audit` reports critical and high findings in the packages the app ships, including unauthenticated remote code execution advisories against Next.js and a fail-open advisory against the auth library. The owner needs the safely removable findings gone. For the rest, the raw audit output does not say which vulnerable code this app can actually reach, or what to do about it.

## Goals
- Remove every critical and high finding that can be removed without a downgrade, a forced fix or an unproven breaking change.
- Give the owner an evidence-based assessment and a next step for each finding that remains.
- Keep the app's behaviour the same for users.

## User Stories
- **Must**: As the owner, I want safely fixable findings removed, so that users are not exposed to known flaws with a published fix. (AC1 to AC5)
- **Must**: As the owner, I want each remaining finding explained with file references, so that I can decide what to do without repeating the analysis. (AC6, AC7)
- **Must**: As a user, I want sign-in, topics, email, export and transcription to work as before. (AC8 to AC11)
- **Should**: As the owner, I want to know what `infra/` reports, without changes to it. (AC12)

## Non-Goals
- Zero audit findings. Moderate and low findings are reduced only as a side effect and need no individual assessment.
- Changes to `infra/` or `backend/`.
- A Next.js major upgrade; the target line is 15.5.x.
- `npm audit fix --force`, or any downgrade presented as a fix (for example cheerio 0.22, or next-auth 4.x).
- New features, flags, env vars, UI changes, or refactoring beyond what an accepted upgrade needs.
- CI audit gates or automated dependency updates.
- Tests against real services, a Vercel deployment, or changes to Vercel settings.

## Acceptance Criteria
- [ ] AC1: The installed `next` is 15.5.31, and `npm audit --omit=dev` reports no advisory against `next` itself.
- [ ] AC2: No critical or high advisory remains, in production or dev dependencies, where a fixed version is available within the declared version ranges of the root `package.json` and of the parent packages.
- [ ] AC3: In `npm audit --omit=dev`, the critical and high counts are both lower than the baseline (6 and 40). In the full `npm audit`, both are lower than 7 and 49. No critical or high advisory ID appears that was absent from the baseline, unless it is explained in `residual-findings.md`.
- [ ] AC4: No direct dependency resolves to a lower version than at the base commit, and any transitive package that does is listed with its reason in `residual-findings.md`. `npm ci` succeeds from the committed lockfile without `--force` or `--legacy-peer-deps`, and `npm ls` exits without invalid or missing packages.
- [ ] AC5: Every override and every major upgrade of a direct dependency has a recorded justification in `design.md`: the advisory and its affected range, why an in-range update is not enough, and which tests and API checks show it is safe. A major upgrade also names the reachable code path in this app.
- [ ] AC6: `specs/changes/dependency-security-updates/residual-findings.md` covers every critical and high advisory ID left in the final full `npm audit`, with none missing. Each entry (related advisories may share one) gives: package and installed version, advisory IDs and affected range, production or dev only, how it is pulled in, why it was not fixed, and a recommended owner action.
- [ ] AC7: Each entry in `residual-findings.md` has a verdict of reachable, not reachable or unknown for the vulnerable code path, supported by file references or a command result. "Unknown" states what is missing. Reachable entries come first and state who could trigger the problem and its effect.
- [ ] AC8: `npx tsc --noEmit` and `npm run build` succeed, and the full Jest suite has no failures and at least 4200 passing tests. No existing test is deleted, skipped or weakened to achieve this.
- [ ] AC9: The production build starts locally with dummy env values and no real services. `/`, `/login`, `/forgot-password`, `/reset-password` and `/topics` return 200, `/opengraph-image` returns a PNG, an unknown path returns 404, and the security headers from `next.config.js` are present. `/topics-view` redirects to `/topics?mode=view`, and `/shared-topics` to `/topics?mode=view&shared=1`; a valid `topicId` is carried over, and `/shared-topics` drops an invalid one.
- [ ] AC10: In the same production build, protected data stays closed to signed-out visitors: `/api/auth/session` returns no user and `/api/export/all` does not return data. With the auth secret missing, `/api/export/all` and `/api/audio/test` still refuse the request (no 2xx) and return no data.
- [ ] AC11: The features that use upgraded libraries behave as before with the real libraries, not mocks of them: HTML to plain text for search (including empty and malformed HTML), HTML sanitising and Markdown export, building an email message with its recipient, subject and body, and preparing an audio upload for transcription.
- [ ] AC12: No file under `infra/` or `backend/` changes. `residual-findings.md` states the `infra/` audit result, and any new minimum Node.js version the updated packages require compared with the baseline, or that there is none.

## Background
Figures were measured on 2026-12-29 with Node 22.24 and npm 10.9.9.

| Audit | Critical | High | Moderate | Low |
| ----- | -------- | ---- | -------- | --- |
| Root, `--omit=dev` | 6 | 40 | 4 | 0 |
| Root, including dev | 7 | 49 | 24 | 1 |
| `infra/` | 0 | 0 | 0 | 0 |

npm counts affected packages, not advisories: one flaw can mark a whole dependency chain, and one package can carry many advisories.

- **Next.js** is pinned to 15.5.7. All advisories against it in the audit are fixed by 15.5.31. The app has no middleware, rewrites, i18n or custom server and never imports `next/image`, but `/_next/image` is still served by default and Server Actions are used heavily.
- **Auth**: route protection is the client-side `app/components/ProtectedRoute.tsx` plus a session check in each action or API route (`lib/auth.ts`). A signed-out request for a protected page therefore returns 200, and the browser then goes to `/login`.
- **MongoDB** (`lib/mongodb.ts`): the critical SRV advisory is fixed only from 7.8.0, a major upgrade. The latest `@auth/mongodb-adapter` accepts only mongodb 6 as a peer; nothing in the app imports that adapter.
- **Email** (`lib/email.ts`): nodemailer's advisories have different fixed versions, the highest above 10.0.5. The latest next-auth beta accepts nodemailer 7 or 8 as a peer.
- **HTML parsing** (`lib/rag/loader.ts`, `lib/export/markdown.ts`): cheerio's latest version depends on affected parser majors, and npm's suggested fix is a downgrade.
- **Speech** (`lib/interview/kokoroWorker.ts`): kokoro-js runs only in a browser worker, and its latest version needs an older transformers major. That chain brings in `tar` and `sharp`.
- **Tests today**: the email tests mock nodemailer, and `lib/rag/loader.ts` has no direct test, so a broken upgrade of either could pass the current suite.

## Assumptions
- "Removed safely" means no downgrade, no peer conflict, and passing tests, build and smoke check. When safety cannot be shown, the finding stays and is documented.
- Dev-only critical and high findings are in scope, but come after production ones.
- Removing an unused direct dependency is an acceptable fix if a search shows that nothing uses it.
- The Node version on Vercel is unknown, so a raised minimum is reported to the owner, not treated as verified.
- Advisories published after the final audit run are out of scope; `residual-findings.md` records the audit date.
