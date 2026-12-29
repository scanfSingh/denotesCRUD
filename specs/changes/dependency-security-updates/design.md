# Design: dependency-security-updates

## Approach
Take every fix the declared ranges already allow (`npm audit fix`, never `--force`), pin `next` to 15.5.31, remove four unused direct packages, make two direct major-type upgrades (nodemailer 10, sharp 0.35), and add three small overrides. No application code changes: `lib/`, `app/` and `jest.config.ts` stay as they are apart from new or extended tests.

What cannot be fixed safely stays, and is documented in `residual-findings.md`. That is the MongoDB SRV advisory (needs mongodb 7), the cheerio parser chain and `tar`.

Rejected alternative: a plain `npm update`. It reaches the same critical and high counts, but changes over 100 more lockfile entries (React, TypeScript, Jest and others) and makes any regression harder to trace.

The whole sequence was run on copies of the manifests under `/tmp` on 2026-12-29 (Node 22.24, npm 10.9.9). It ends with a clean `npm ci --ignore-scripts` and `npm ls`.

| Audit | Baseline critical / high | Expected critical / high |
| ----- | ------------------------ | ------------------------ |
| `npm audit --omit=dev` | 6 / 40 | 1 / 9 |
| `npm audit` | 7 / 49 | 1 / 12 |

No critical or high advisory ID is new.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| package.json | modify | Exact target below |
| package-lock.json | modify | Produced by the commands in tasks.md |
| `lib/rag/__tests__/loader.test.ts` | add | AC11a, real cheerio |
| `lib/__tests__/email.transport.test.ts` | add | AC11c, real nodemailer |
| `lib/audio/__tests__/transcribe.test.ts` | modify | AC11d, add cases only |
| specs/changes/dependency-security-updates/residual-findings.md | add | AC6, AC7, AC12 |

### Target package.json changes
| Entry | From | To |
| ----- | ---- | -- |
| dependencies.next | 15.5.7 | 15.5.31 (exact) |
| dependencies.nodemailer | ^7.0.11 | ^10.6.11 |
| devDependencies.sharp | ^0.34.4 | ^0.35.6 |
| dependencies.@auth/mongodb-adapter | ^3.11.1 | removed |
| dependencies.@types/nodemailer | ^7.0.4 | removed |
| devDependencies.eslint, eslint-config-next | ^9.34.0, latest | removed |

```json
"overrides": {
  "next": { "postcss": "^8.5.28" },
  "next-auth": { "nodemailer": "$nodemailer" },
  "@huggingface/transformers": { "sharp": "$sharp" }
}
```

Expected resolved versions: next-auth 5.0.0-beta.32, @auth/core 0.41.3, mongodb 6.22.0, nodemailer 10.6.11, sharp 0.35.6 (one copy), every `@tiptap/*` 3.35.3, ws 8.23.4, form-data 4.0.7, postcss 8.5.34 under next, tar 7.5.24, no zod. Newer patch versions are fine if published since.

## Decisions

### In range, no manifest change
- **next-auth beta.32** clears GHSA-8fpg, GHSA-7rqj and GHSA-xmf8. npm's `latest` tag is 4.x, a downgrade, so never run `npm install next-auth`.
- **mongodb 6.22** clears GHSA-77w5.
- **Tiptap**: `npm audit fix` moves only `core` and `pm`. All nine packages are updated together so versions match.
- **openai 4** stays. Its ws and form-data findings are fixed in range.
- **sanitize-html** stays pinned at 2.18.2. Its nested domutils moves to the fixed 4.1.2 in range, so 2.19.0 brings no audit gain.

### Removed packages
- **@auth/mongodb-adapter**: nothing imports it. Removal also frees the `mongodb ^6` peer for a later mongodb 7 upgrade.
- **@types/nodemailer**: nodemailer 10 ships its own types. Removal drops the AWS SDK and fast-xml-parser chain.
- **eslint, eslint-config-next**: there is no ESLint config or lint script, and CLAUDE.md states no linter is configured. They were the only packages requiring zod.
- **zod** (GHSA-mrhx, <4.6.6): an optional peer of openai 4, whose range `^3.23.8` has no fixed version. The app does not import it. In openai it is loaded only by `helpers/zod.js` and the vendored zod-to-json-schema, which the app does not use; `require("openai")` was checked with zod absent. npm keeps a stale lockfile entry, so tasks.md removes it explicitly.

### Major upgrade: nodemailer 7 to 10
| Advisory | Affected | First clear major | Reachable here |
| -------- | -------- | ----------------- | -------------- |
| GHSA-2x7j addressparser | <9.1.0 | 9.1 | **Yes** |
| GHSA-v53p addressparser | <=10.0.5 | 10 (10.0.6+) | **Yes** |
| GHSA-p6gq `raw` option | <=9.0.0 | 9 | No, `raw` is never set |
| GHSA-r7g4 OAuth2 TLS | <=8.0.7 | 8 | No, app-password login only |

- **Path**: `registerUser` in `app/actions.ts` checks only that `email` is not empty, with no format or length check on the server. It passes the value to `sendVerificationEmail`, then `sendEmail` in `lib/email.ts`, then nodemailer's `to`. The caller does not need to be signed in. This applies only when `RESEND_API_KEY` is unset and Gmail is configured.
- **Measured**: a 40 KB address made of `a,` pairs blocks for 2.8 s on 7.0.13 and 0.19 s on 10.6.11. Cost on version 7 grows with the square of the length, and the action accepts bodies up to 1 MB.
- **Why 10**: it is the lowest major that clears all four. Version 11 is days old and also rejects malformed addresses that are accepted today.
- **API check**: breaking changes in 8 to 10 are a renamed error code (`NoAuth`), TLS checks on remote content fetches, and Node >=20. The app uses none of the first two. The package ships both CommonJS and ESM, so Jest needs no config change. `lib/email.ts` type-checked against 10.6.11 with imports from other app modules stubbed. A message built with the app's option shape had the same headers and envelope on 7 and 10.
- **Tests**: new `email.transport.test.ts`, run on 7 first, plus the existing `email.*.test.ts`.

### Major-type upgrade: sharp 0.34 to 0.35
- Fixes GHSA-f88m, GHSA-rgj7 and GHSA-wq5f (<0.35.5). No 0.34.x release is fixed.
- **Path**: `/_next/image` is served by default, and a self-hosted `next start` uses sharp for it. On Vercel the platform handles image optimisation.
- next 15.5.31 declares `^0.34.3 || ^0.35.5`, so 0.35 is supported.
- **Check**: `scripts/generate-brand-assets.js` ran on 0.35.6 and produced PNGs with pixels identical to the committed files.

### Overrides
| Override | Why an in-range update is not enough | Why it is safe |
| -------- | ------------------------------------ | -------------- |
| next > postcss ^8.5.28 | next pins 8.4.31. GHSA-6g55 (<=8.5.11) and GHSA-r28c (<=8.5.17) | Same major, already used by Tailwind and sanitize-html. Runs at build time on our own CSS; `npm run build` covers it |
| next-auth > nodemailer (root version) | beta.32 has an optional peer `^7.0.7 \|\| ^8.0.5`, and neither major clears the two reachable advisories | next-auth loads nodemailer only in `providers/nodemailer` and `providers/email`. The app uses Google and Credentials only (`lib/auth.ts`). Type-check, build and auth smoke checks cover it |
| @huggingface/transformers > sharp (root version) | transformers 3 needs `^0.34.1`, and kokoro-js needs transformers 3 | Speech runs only in the browser worker and is aliased to empty on the server (`next.config.js`), so this sharp copy is never loaded |

Remove the next-auth override if the app ever adds an email sign-in provider, or once next-auth accepts nodemailer 10.

### Not changed, documented as residual
- **mongodb 7** (GHSA-qmhq, critical, <7.8.0). Verdict: unknown.
  - The flaw needs a `mongodb+srv://` URI and an attacker who can forge or control the DNS answers for it. The URI is set by the owner, so users cannot trigger it, but DNS is still trusted. The production URI scheme is not visible in the repo.
  - The published 7.0 breaking changes (AWS auth, change streams, cursor `stream()` transform, removed deprecated APIs, server 4.4+, Node >=20.19) do not match any usage found in the app.
  - Tests mock the driver and no MongoDB server was available, so connection and BSON behaviour cannot be proven here. That fails the "tests show it is safe" rule.
  - Owner action: test 7.10.1 against a staging cluster, then upgrade. Until then, a standard `mongodb://` URI avoids the SRV lookup.
- **cheerio > domutils** (GHSA-42h4, GHSA-67qx, <=4.0.2). No fixed 3.x exists.
  - `removeSubsets` is reachable: a signed-in user's saved note goes through `lib/rag/notesLoader.ts` to `htmlToPlainText` in `lib/rag/loader.ts`. This does not depend on whether Upstash is configured. A 160 KB note of short paragraphs took 3.8 s and 320 KB took 16.7 s. `getFeed` is not called.
  - Overriding domutils to 4 breaks cheerio: `adapter.isTag is not a function`.
  - domutils is only part of the cost; cheerio's own `.map()` takes a similar share. The follow-up is to rewrite `extractBlockText` or cap its input.
- **cheerio > parse5** (GHSA-wp8c, <8.1.1). Not reachable: it needs two unpaired low surrogates, and note content is read back from MongoDB, whose UTF-8 encoding replaces them (checked with BSON). An override to 8 works in Node, but goes outside cheerio's range, needs a Jest config change and leaves cheerio flagged through domutils.
- **tar 7** (fixed in 8). Used only by onnxruntime-node's install script, which reads one archive from the official GitHub release. Overriding to 8 breaks that script on Linux x64: it pipes into `tar.t()`, which returns a Promise in version 8. Setting `ONNXRUNTIME_NODE_INSTALL_CUDA=skip` in the build environment avoids the download and `tar`.
- **jsdom > parse5** (jest-environment-jsdom, @types/jsdom): development only, parses our own test markup.

## Data Model
None.

## Server Actions / API
None changed.

## UI
None.

## Feature Flag / Env
None. No setup doc needs an update.

## Minimum Node Version
Unchanged at 22.12.0. sanitize-html 2.18.2 already declares `>=22.12.0` for production, and the highest new requirement is `>=20.9.0` (sharp). The dev tools already need Node 22. The owner should confirm that the Vercel project uses Node 22.12 or later.

## Commands
Existing: `npm ci`, `npm run dev`, `npm run build`, `npm run start`, `npx tsc --noEmit`, `npm test`. No linter. Jest and the build were not run during design, so task 1 records the baseline.

## Risks
- **Install scripts**: scratch installs used `--ignore-scripts`. The real `npm ci` also runs the onnxruntime-node script, which may need network access to GitHub.
- **Not provable locally**: Gmail delivery, Google sign-in, a live MongoDB connection, sharp inside a self-hosted image request on other platforms, and the Vercel runtime.
- **Tiptap 3.13 to 3.35** is a large minor jump that brings newer ProseMirror packages. Component tests mock the editor, and only `tiptapSchema.test.ts` uses the real library, so check the editor by hand in a browser.
- **Signup input**: nodemailer 10 still takes about 3 s on a 1 MB address list. A server-side format and length check in `registerUser` is a recommended follow-up, outside this change.
- **Drift**: advisories or versions published after 2026-12-29 can change the counts.
