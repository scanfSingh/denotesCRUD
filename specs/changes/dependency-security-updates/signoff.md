# Signoff: dependency-security-updates

Generated: 2026-12-29T15:21:52Z
Branch: fix/dependency-security-updates

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | All 8 tasks in `tasks.md` are ticked. Task 7 discloses the `/opengraph-image` gap. |
| 2 Spec conformance | ✅ | Only files listed in `design.md` changed, plus the spec files. `package.json` and its three overrides match the design. Nothing imports the removed packages in app code, `scripts/`, config files or CI; only inert `eslint-disable` comments remain. |
| 3 Acceptance criteria | ✅ | All met, except that the `/opengraph-image` PNG in AC9 is environment-blocked, with a justified gap in `test.md` Notes. The test diff only adds lines. |
| 4 Safety & hygiene | ✅ | No application code, env vars or secrets changed. Every lockfile URL points to registry.npmjs.org. |
| 5 Jest | ✅ | Two shards covering the full suite: 356 suites and 4227 tests passed, 0 failed. |
| 6 Type-check and build | ✅ | `npx tsc --noEmit` and `npm run build` exit 0. The build's lint step passes without eslint installed. No tracked file changed. |

The gates ran on commit 87a6115. Afterwards (before publication, some details of unfixed weaknesses were removed from these documents) `residual-findings.md`, `design.md` and `test.md` were corrected. The reviewer checked those corrections against the code and did not rerun Jest, the type-check or the build, because only these documents changed.

## Acceptance Criteria
- [x] AC1: `next` is 15.5.31 and the production audit has no advisory against it — `package.json:41`, `package-lock.json:7827`
- [x] AC2: `npm audit fix --dry-run` changes or removes no package; parent packages limit domutils to ^3, parse5 to ^7 and tar to ^7 — `package.json:68`
- [x] AC3: critical / high fell from 6 / 40 to 1 / 9 (production) and from 7 / 49 to 1 / 12 (full). Critical and high advisory IDs fell from 88 to 25, none new — `residual-findings.md`, first table
- [x] AC4: no lockfile entry has a lower version than at dd3fa0d. A clean `npm ci` exits 0 with and without install scripts, and `npm ls` exits 0 — `package-lock.json`
- [x] AC5: each override and both major-type upgrades are justified — `package.json:43`, `package.json:63`, `package.json:68`; `design.md`, "Decisions"
- [x] AC6: the 25 advisory IDs in `residual-findings.md` match the final full audit exactly — `residual-findings.md`, "Findings"
- [x] AC7: every entry has a verdict with evidence, reachable first, and the cited code locations the reviewer checked show what is claimed, including the corrected domutils condition — `app/rag-actions.ts:125`, `lib/rag/ingest.ts:50`, `lib/rag/ingest.ts:80`, `lib/rag/loader.ts:85`, `lib/mongodb.ts:10`, `next.config.js:53`
- [x] AC8: type-check and build pass, with 4227 passing tests. The new and extended test files also pass on the dd3fa0d dependencies — `lib/rag/__tests__/loader.test.ts`, `lib/__tests__/email.transport.test.ts`, `lib/audio/__tests__/transcribe.test.ts`
- [x] AC9: the listed pages return 200, an unknown path returns 404, and the security headers and all redirects are correct, including the dropped invalid `topicId` — `next.config.js:26`, `app/topics-view/page.tsx:14`, `app/shared-topics/page.tsx:17`; tests `app/shared-topics/__tests__/page.test.tsx:14`, `app/topics-view/__tests__/page.test.tsx:31`. **Exception:** the `/opengraph-image` PNG is not verified; see Known issues.
- [x] AC10: signed out, `/api/auth/session` returns `null` and `/api/export/all` returns 401. With no auth secret, `/api/export/all` and `/api/audio/test` return 500 and no data — `lib/export/guard.ts:56`, `app/api/audio/test/route.ts:12`; test `lib/__tests__/auth.secret.test.ts:50`
- [x] AC11: tests use the real cheerio, sanitize-html, nodemailer and openai libraries — `lib/rag/loader.ts:114`, `lib/export/markdown.ts:248`, `lib/email.ts:112`, `lib/audio/transcribe.ts:19`; tests are the three files under AC8, plus `lib/security/__tests__/sanitizeHtml.test.ts` and `lib/export/__tests__/markdown.test.ts`
- [x] AC12: nothing under `infra/` or `backend/` changed, the `infra/` audit reports 0 findings, and the minimum Node.js version stays at 22.12.0 — `residual-findings.md`, summary

## Known issues
**Not verified**
- `/opengraph-image` PNG: the image contains emoji (`app/opengraph-image.tsx:131`) that `next/og` downloads from cdn.jsdelivr.net, which the sandbox cannot reach. A build of dd3fa0d fails the same way, so this is not a regression. Open the route on a preview deployment before release.
- A live MongoDB connection, real Google sign-in, and Gmail or Resend delivery.
- OpenAI, Gemini, Groq and Upstash calls.
- Speech in the browser worker.
- The Vercel runtime, including its Node.js version. Confirm that it is 22.12 or later.

**Developer results the reviewer did not repeat**
- The Tiptap 3.13 and 3.35 comparison in headless Chrome. `test.md` records one small difference: after a click below a lone heading, Align applies to the heading.
- The brand image comparison on sharp 0.35.
- The design-stage trials that forced domutils 4 and tar 8, and the nodemailer 7 timing.

**Remaining findings (1 critical and 12 high packages; details in `residual-findings.md`)**
- domutils through cheerio, reachable: any signed-in user with large notes can block the Node process, **whether or not Upstash is configured**. Details were given to the owner privately, because this repository is public. Follow-up: rewrite `extractBlockText` or cap its input, and rate-limit re-indexing.
- mongodb GHSA-qmhq-mh7j-xr7c, critical, unknown: it matters only if the production URI uses `mongodb+srv://`. Test mongodb 7.10.1 on staging, then upgrade.
- tar, install script only: set `ONNXRUNTIME_NODE_INSTALL_CUDA=skip` in the build environments.
- parse5 and domutils `getFeed`: not reachable.

**Pre-existing, recommended follow-up**
- `registerUser` needs the server-side validation and rate limits that `resendVerificationEmail` has. Details were given to the owner privately, because this repository is public.

**Documentation**
- `.claude/skills/denotes-project/SKILL.md:13` still mentions the removed MongoDB adapter. Left unchanged on purpose, for the owner to decide.
