# Tasks: dependency-security-updates

One backend-engineer runs all tasks in order. Tasks 2 to 7 share the lockfile, so none can run in parallel.

## Implementation Checklist

- [x] **1. Characterization tests on the old versions** (owner: backend-engineer; depends on: none; covers AC8, AC11)
  - Files: `lib/rag/__tests__/loader.test.ts`, `lib/__tests__/email.transport.test.ts`, `lib/audio/__tests__/transcribe.test.ts`
  - Run `npm ci`, `npx tsc --noEmit` and `npm test`, and record the baseline and any existing failures.
  - Write the AC11a, AC11c and AC11d tests from test.md. Existing cases in `transcribe.test.ts` stay unchanged.
  - Done when the new tests pass on the old versions.
- [x] **2. Remove unused packages** (owner: backend-engineer; depends on: 1; covers AC2, AC3)
  - Files: `package.json`, `package-lock.json`
  - `npm uninstall @auth/mongodb-adapter eslint eslint-config-next`
  - Done when a search still finds no import of them and `npx tsc --noEmit` passes.
- [x] **3. In-range security updates** (owner: backend-engineer; depends on: 2; covers AC2, AC4, AC11)
  - Files: `package-lock.json`
  - `npm audit fix` (exits 1 because findings remain; never add `--force`).
  - `npm update @tiptap/core @tiptap/pm @tiptap/react @tiptap/starter-kit @tiptap/extension-image @tiptap/extension-link @tiptap/extension-placeholder @tiptap/extension-text-align @tiptap/extension-underline`
  - Delete the leftover `packages["node_modules/zod"]` entry from `package-lock.json`, then run `npm install`.
  - Done when next-auth is 5.0.0-beta.32, mongodb is 6.22.0, all `@tiptap/*` share one version, `npm ls zod` is empty, and `npm test` passes.
- [x] **4. Next.js 15.5.31 and the postcss override** (owner: backend-engineer; depends on: 3; covers AC1, AC5, AC9)
  - Files: `package.json`, `package-lock.json`
  - Set both in the same edit, then run `npm install`. If the override is added after the next upgrade, npm keeps postcss 8.4.31 and `npm ls` fails.
  - Done when `npm ls next postcss` shows 15.5.31 and no 8.4.31, and `npm run build` passes.
- [x] **5. nodemailer 10 and the next-auth override** (owner: backend-engineer; depends on: 4; covers AC2, AC5, AC11)
  - Files: `package.json`, `package-lock.json`
  - `npm uninstall @types/nodemailer`, set `nodemailer` to `^10.6.11` and add the override in one edit, then run `npm install`.
  - Done when `npx tsc --noEmit` and all `lib/__tests__/email.*.test.ts` pass without edits to them.
- [x] **6. sharp 0.35 and the transformers override** (owner: backend-engineer; depends on: 5; covers AC2, AC5)
  - Files: `package.json`, `package-lock.json`
  - Set `sharp` to `^0.35.6` and add the override in one edit, then run `npm install`.
  - Done when `npm ls sharp` shows one version, and `npm run generate:brand` leaves image pixels unchanged. Restore the generated files afterwards.
- [x] **7. Full verification** (owner: backend-engineer; depends on: 6; covers AC1 to AC5, AC8 to AC12)
  - Files: none, unless a failure needs a fix in a file above
  - Delete `node_modules`, then run `npm ci`, `npm ls`, `npx tsc --noEmit`, `npm test` and `npm run build`. Next, do the AC9 and AC10 smoke checks from test.md with dummy env values, plus one `/_next/image` request for a local PNG.
  - Save both `npm audit --json` outputs. Expected critical / high: 1 / 9 for production, 1 / 12 in full.
  - Compare the lockfile with `git show dd3fa0d:package-lock.json` for downgrades, and check that `infra/` and `backend/` are unchanged.
- [x] **8. Write residual-findings.md** (owner: backend-engineer; depends on: 7; covers AC4, AC6, AC7, AC12)
  - Files: `specs/changes/dependency-security-updates/residual-findings.md`
  - Start with the audit date, before and after counts, the `infra/` result (0 findings), the minimum Node version (22.12.0, unchanged) and any transitive downgrades.
  - One table, reachable entries first: package, advisory IDs, severity, affected range, installed version, production or dev, pulled in by, verdict, file:line evidence or command result, why not fixed, owner action.
  - For reachable entries, also state who can trigger the problem and its effect.
  - Done when the IDs match the final full audit exactly.

## Expected Remaining Critical and High Findings
| Package | Severity | Advisory IDs | Verdict |
| ------- | -------- | ------------ | ------- |
| domutils 3.2.2 (also flags cheerio, cheerio-select, css-select, htmlparser2) | high | GHSA-42h4-gpjh-8xhf | reachable by a signed-in user |
| domutils 3.2.2 | high | GHSA-67qx-9g9r-35qr | not reachable |
| mongodb 6.22.0 | critical | GHSA-qmhq-mh7j-xr7c | unknown: production URI scheme |
| parse5 7.3.0 (also flags its two adapters; in dev, jsdom, @types/jsdom, jest-environment-jsdom) | high | GHSA-wp8c-jm64-5g84 | not reachable |
| tar 7.5.24 | high | 21 IDs, listed by the final audit | not reachable at runtime; install script only |

## Notes
- Do not run `npm audit fix --force` or `npm install next-auth`; both can downgrade.
- `email.transport.test.ts`: mock `nodemailer` with a factory that calls the real `createTransport({ streamTransport: true, buffer: true })` through `jest.requireActual`, taking `default` if present. This works on both 7 and 10.
- `registerUser` input checks and the `extractBlockText` cost are follow-ups for the owner. Do not fix them in this change.
- If a step fails and the cause is not clear, revert that step and record the package as residual.
- Task 7 was completed with one environment-blocked check: `/opengraph-image` (AC9). See the gap recorded in test.md Notes.
