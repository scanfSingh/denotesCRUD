# Residual findings: dependency-security-updates

Final audit run: 2026-12-29, Node 22.24.0, npm 10.9.9. Compared with base commit dd3fa0d.

| Audit | Before (critical / high / moderate / low) | After (critical / high / moderate / low) |
| ----- | ----------------------------------------- | ---------------------------------------- |
| `npm audit --omit=dev` | 6 / 40 / 4 / 0 | 1 / 9 / 3 / 0 |
| `npm audit` | 7 / 49 / 24 / 1 | 1 / 12 / 21 / 0 |
| `npm audit` in `infra/` | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 (nothing under `infra/` changed) |

npm counts affected packages, not advisories. The 13 critical and high packages in the full audit carry 25 critical and high advisory IDs, down from 88. None is new.

- **Fixes still available in range:** none. `npm audit fix --dry-run` changes and removes no package.
- **Minimum Node.js version:** 22.12.0, unchanged. It comes from `sanitize-html` 2.18.2, before and after. The highest new requirement is 20.9.0 (`sharp`). Confirm that the Vercel project uses Node 22.12 or later.
- **Downgrades:** none, direct or transitive, comparing every lockfile entry with dd3fa0d.

## Findings

Reachable entries come first. "Production" means the package is in the `--omit=dev` audit.

| # | Package, installed version | Severity and advisory IDs | Affected range | Scope and how it is pulled in | Verdict |
| - | -------------------------- | ------------------------- | -------------- | ----------------------------- | ------- |
| 1 | domutils 3.2.2. Also flags cheerio 1.2.0, cheerio-select, css-select, htmlparser2 10.1.0 | high: GHSA-42h4-gpjh-8xhf | >=1.3.0 <=4.0.2 | Production; cheerio (direct) | **Reachable** by a signed-in user |
| 2 | mongodb 6.22.0 | critical: GHSA-qmhq-mh7j-xr7c | >=3.3.3 <7.8.0 | Production; direct | **Unknown**: depends on the production URI |
| 3 | domutils 3.2.2 | high: GHSA-67qx-9g9r-35qr | >=2.8.0 <=4.0.2 | Production; cheerio (direct) | Not reachable |
| 4 | parse5 7.3.0. Also flags cheerio, parse5-htmlparser2-tree-adapter, parse5-parser-stream; in dev, jsdom, @types/jsdom, jest-environment-jsdom | high: GHSA-wp8c-jm64-5g84 | >=7.0.0 <8.1.1 | Production through cheerio; dev through jest-environment-jsdom | Not reachable |
| 5 | tar 7.5.24 | high: 21 IDs, listed in section 5 | <8.0.0 (one: <8.0.2) | Production; kokoro-js > @huggingface/transformers > onnxruntime-node | Not reachable at runtime; install script only |

### 1. domutils `removeSubsets`: reachable

- **Who and effect:** a signed-in user who saves a large note made of many short paragraphs. The re-index after the save blocks the Node process, which can delay other requests on the same instance. No data is exposed. The cost adds up over all of the user's notes and recurs on every re-index.
- **When it applies:** whether or not Upstash Vector is configured. Details were given to the owner privately, because this repository is public.
- **Path:** saving a note calls `scheduleUserContentReindex` (`app/actions.ts:2150`, `lib/rag/ingest.ts:79-84`). That loads all the user's notes and runs `htmlToPlainText` on each (`lib/rag/notesLoader.ts:32`). `extractBlockText` then calls cheerio's `.find()` and wraps every block (`lib/rag/loader.ts:85-90`), which reaches `removeSubsets` through `prepareContext` in css-select. A note field may be up to 1 MB (`lib/notes/limits.ts:6`).
- **Measured** with the installed packages and the same cheerio calls: 40 KB took 0.3 s, 80 KB 0.9 s and 160 KB 3.8 s. One `removeSubsets` call on the 160 KB note's paragraphs took 1.9 s.
- **Why not fixed:** cheerio 1.2.0 is the latest version and needs domutils 3, which has no fixed release. Forcing domutils 4 breaks cheerio (`adapter.isTag is not a function`, found during design). npm suggests cheerio 0.22, a downgrade.
- **Owner action:** in a follow-up, rewrite `extractBlockText` or cap its input, and rate-limit re-indexing. Upgrading domutils alone would remove only part of the cost. **Not done in this change.**

### 2. mongodb SRV validation: unknown

- **What is missing:** whether the production `MONGODB_URI` starts with `mongodb+srv://`. The value is read from the environment (`lib/mongodb.ts:10-14`) and is not in the repo.
- **If it does:** someone who can forge or control the DNS answers for that host could redirect database traffic. App users cannot trigger this, because only the owner sets the URI. TLS certificate checks are not relaxed (`lib/mongodb.ts:3-5`).
- **If it is a plain `mongodb://` URI:** there is no SRV lookup, so the flaw is not reachable.
- **Why not fixed:** the fix needs mongodb 7.8.0 or later, a major upgrade. The tests mock the driver and no MongoDB server was available, so connection and data behaviour could not be shown to be safe.
- **Owner action:** test mongodb 7.10.1 against a staging cluster, then upgrade. The peer limit from `@auth/mongodb-adapter` is gone. Until then, a standard `mongodb://` URI avoids the lookup.

### 3. domutils `getFeed`: not reachable

- **Evidence:** a search of `app/`, `lib/` and `scripts/` finds no call to `getFeed`, and neither cheerio nor cheerio-select mentions it. In htmlparser2 it is used only by `parseFeed`, which the app does not call.
- **Why not fixed:** same as entry 1.
- **Owner action:** none now. Upgrade cheerio when a release supports domutils 4.1 or later.

### 4. parse5 surrogate handling: not reachable

- **Condition:** the flaw needs unpaired low surrogates in the parsed string.
- **Evidence, production:** cheerio is used in two files, and neither can receive such a string.
  - `lib/rag/loader.ts:116` and `lib/export/markdown.ts:251` parse content read back from MongoDB (`lib/rag/notesLoader.ts:24-27`, `lib/export/data.ts:88` and `:121`). A BSON round trip with the installed driver turned each unpaired surrogate into U+FFFD.
  - `lib/rag/loader.ts:48` parses a fetched page. `res.text()` decodes UTF-8, which cannot produce surrogates on their own. The route also needs the ingest secret (`app/api/rag/ingest/route.ts:30-34`); the other caller, `adminIngestRagUrls`, needs an admin (`app/rag-actions.ts:42-49`).
  - Numeric entities such as `&#xDC00;` also became U+FFFD, in both cheerio and sanitize-html.
- **Evidence, dev:** jsdom is only the Jest environment (`jest.config.ts:6`) and parses the repo's own test markup.
- **Why not fixed:** cheerio 1.2.0 and jsdom 26 need parse5 7, which has no fixed release.
- **Owner action:** none now. Upgrade cheerio and jest-environment-jsdom when they accept parse5 8.1.1 or later.

### 5. tar: not reachable at runtime

IDs, all high:

- GHSA-25mm-r35j-6hgm
- GHSA-mhqm-9wj8-w7r4
- GHSA-jmj2-9c5q-vw73
- GHSA-hqgx-p3r3-2cfg
- GHSA-gvrf-jx37-rjv5
- GHSA-6wwr-g865-f46r
- GHSA-4pf9-5fpx-xmr6
- GHSA-3wwj-8j6r-q339
- GHSA-98v3-7xjr-fg83
- GHSA-wpwg-r92p-fjjh
- GHSA-rgjp-p5j7-w36x
- GHSA-qv2w-fc3h-pm27
- GHSA-mpg7-vg3p-wc3m
- GHSA-ffhw-4r4q-5cwv
- GHSA-7c32-79xj-j3jp (affects <8.0.2)
- GHSA-72fp-85cc-g945
- GHSA-xm6h-2993-3ch9
- GHSA-9hmx-4f52-v64x
- GHSA-5qxq-cgm8-6j7r
- GHSA-343g-5v7x-x325
- GHSA-9239-v992-p74f

- **Evidence:** the only file in `node_modules` that loads `tar`, outside `tar` itself, is `onnxruntime-node/script/install.js`, its postinstall script. On Linux x64 it downloads one archive from the ONNX Runtime GitHub release and picks out four fixed file names. The app never runs it: speech loads only in a browser worker (`lib/interview/tts.ts:148`), which the server build replaces with an empty module (`next.config.js:53-57`).
- **Remaining exposure:** a tampered GitHub release archive, during `npm ci` on a build machine.
- **Why not fixed:** onnxruntime-node 1.21.0 needs tar 7, and every 7.x release is affected. In design, forcing tar 8 broke the install script.
- **Owner action:** set `ONNXRUNTIME_NODE_INSTALL_CUDA=skip` in the Vercel and CI build environments. The script then exits before it downloads or unpacks anything. The files it fetches are for NVIDIA GPUs, which this app does not use.

## Packages removed because nothing used them

| Package | Scope | Check |
| ------- | ----- | ----- |
| @auth/mongodb-adapter | production | No import in the repo |
| @types/nodemailer | production (types only) | nodemailer 10 ships its own types; `npx tsc --noEmit` passes. Also removes the AWS SDK and fast-xml-parser chain |
| eslint, eslint-config-next | dev | No ESLint config and no lint script |
| zod (transitive, optional peer of openai 4) | production | `npm ls zod` is empty; the type-check, build and transcription tests with the real openai client pass |

## Suggested follow-ups, not done here

- **Signup input:** add server-side validation and rate limits to `registerUser`, matching `resendVerificationEmail`. This gap existed before this change. Details were given to the owner privately, because this repository is public.
- **Note indexing cost:** see entry 1.
