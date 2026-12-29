# Test Plan: dependency-security-updates

Most criteria concern installed packages and the production build, so their evidence is a command and its result. New unit tests are limited to behaviour that the current suite hides behind mocks or does not cover.

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| AC1 | Next.js fixed | `npm ls next` shows 15.5.31; `npm audit --omit=dev --json` lists no advisory whose package is `next` | command | none |
| AC2 | No in-range fix left | `npm audit fix --dry-run` (never `--force`) offers no change that removes a critical or high advisory; each remaining one is checked against its parents' declared ranges with `npm ls <package>` and `npm explain <package>` | command | none |
| AC3 | Counts drop, nothing new | Critical and high counts from both audits are below the baseline; the final set of critical and high advisory IDs minus the baseline set is empty or explained | command | none |
| AC4 | No downgrade, clean install | Lockfile versions compared with `git show dd3fa0d:package-lock.json`; `npm ci` and `npm ls` exit 0 | command | none |
| AC5 | Overrides and majors justified | Each `overrides` entry and each direct major change in the `package.json` diff has a matching justification in `design.md` | document review | n/a |
| AC6 | Residual file complete | Critical and high advisory IDs in the final full audit, compared with the IDs in `residual-findings.md`: none missing; each entry has all required fields | command and document review | none |
| AC7 | Reachability supported | Every entry has a verdict; each cited file exists and shows what is claimed | document review | n/a |
| AC8 | Type-check, tests, build | `npx tsc --noEmit`, `npm test` and `npm run build` exit 0; at least 4200 tests pass; the diff shows no removed, skipped or loosened test | command | as in existing tests |
| AC9 | Production smoke: pages, headers, redirects | `npm run start` with dummy env, then `curl -i` on each path: status, content type, headers and `Location`. Redirects are checked with no `topicId`, a 24-hex `topicId` and, for `/shared-topics`, an invalid one | HTTP smoke; existing app/topics-view/__tests__/page.test.tsx, app/shared-topics/__tests__/page.test.tsx | none for smoke; `next/navigation` in unit tests |
| AC10 | Signed-out and misconfigured auth stay closed | `curl -i` on `/api/auth/session` and `/api/export/all` with a dummy secret; then `/api/export/all` and `/api/audio/test` with both `AUTH_SECRET` and `NEXTAUTH_SECRET` unset: no 2xx and no data | HTTP smoke; existing app/components/__tests__/ProtectedRoute.test.tsx, lib/__tests__/auth.secret.test.ts | none for smoke; `next-auth` in unit tests |
| AC11a | HTML to plain text | `htmlToPlainText` returns "" for empty input, keeps paragraphs on separate lines, drops script and style content, decodes entities, and does not throw on unclosed tags; `fetchUrl` returns title and main text, and null for non-HTML or a failed fetch | lib/rag/__tests__/loader.test.ts (new) | global `fetch`, `@/lib/logger`; real cheerio |
| AC11b | Sanitising and Markdown export | Existing assertions pass unchanged | existing lib/security/__tests__/sanitizeHtml.test.ts, lib/export/__tests__/markdown.test.ts | none for the parsers |
| AC11c | Email message | The real nodemailer builds a message with the expected recipient, subject (including non-ASCII) and HTML body; a transport error makes the helper return false | lib/__tests__/email.transport.test.ts (new) | only the network transport is replaced by a nodemailer in-memory transport; `@/lib/logger` |
| AC11d | Audio upload | The real `openai` client sends a multipart request with the file name, type and model; a 404 on the primary model retries once with the fallback | lib/audio/__tests__/transcribe.test.ts (extend) | the client's `fetch` only |
| AC12 | Scope and Node version | `git diff --name-only dd3fa0d -- infra backend` is empty; the `infra/` audit result and the comparison of `engines.node` between the two lockfiles are in `residual-findings.md` | command and document review | none |

## Notes
- **Justified gaps, no unit test:** AC1 to AC7 and AC12 describe package metadata and documents. A Jest test pinning versions or audit output would break with each new advisory and protect no behaviour.
- **Smoke checks (AC9, AC10)** stay manual commands, because the repo has no end-to-end harness and adding one is out of scope. Use dummy values only, bind to localhost, and point `MONGODB_URI` at an unreachable local address.
- **Protected pages:** `curl` cannot show the move from `/topics` to `/login`, since it happens in the browser. `ProtectedRoute.test.tsx` covers it.
- **Not verified locally:** real Google sign-in, Gmail or Resend delivery, OpenAI, Gemini, Groq and Upstash calls, a live MongoDB connection, speech in the browser worker, and the Vercel runtime. `signoff.md` must list these as not verified.
- **If a library is not upgraded,** its new or extended AC11 test is optional: add it only if cheap, as a guard for the next upgrade.
- Write the new AC11 tests before upgrading and run them against the old versions first, so a later failure points to the upgrade.
- Audit results change as advisories are published. Record the date and raw counts with the final run.
- **Environment-blocked gap, AC9 `/opengraph-image`:** the image contains emoji, which `next/og` downloads from cdn.jsdelivr.net. The sandbox network policy refuses that host (403), so the route returned no PNG. A build of dd3fa0d fails the same way, so this is not a regression, but the PNG itself is **not verified**. `/mock-interview/opengraph-image`, which uses the same library without emoji, returned a 1200x630 PNG. Owner: open `/opengraph-image` on a preview deployment before release.
- **Editor check:** `RichTextEditor.tsx` was exercised in headless Chrome on Tiptap 3.13 and 3.35. Output matched except in one case: after a click in the empty area below a lone heading, Align now applies to the heading instead of the trailing empty paragraph.
