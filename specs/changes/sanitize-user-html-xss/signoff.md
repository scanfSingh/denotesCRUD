# Signoff: sanitize-user-html-xss

Generated: 2026-11-29
Branch: fix/sanitize-user-html-xss (uncommitted changes reviewed against main)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All tasks.md lines are `- [x]` |
| 2 Spec conformance | pass | No hallucinated imports; impacted files match design.md. Extra test files (app/audio-notes/__tests__, app/crud/__tests__, tiptapSchema.test.ts) correspond to test.md rows 13 and 5d |
| 3 Acceptance criteria | pass | See below. No tests deleted or skipped; suite file count went from 118 to 126 (comm shows no test file lost from discovery) |
| 4 Safety and hygiene | pass | No secrets, .env.local untouched, no new env vars, no console.log or debug files. createTopic/updateTopic keep their existing session check |
| 5 Jest | pass | 126 suites, 1583 tests, all passed |
| 6 tsc and build | pass | `tsc --noEmit` exit 0; `npm run build` exit 0 (client bundle with sanitize-html builds). `npm ci --dry-run` succeeds |

## Adversarial checks (throwaway test, deleted)
About 50 extra payloads run through `sanitizeHtml`, all neutralised and idempotent: `jav&#x09;ascript:`, tab-split and entity-encoded schemes, `data:` on links (including raster), `data:image/png` with embedded quote (img dropped), uppercase `DATA:IMAGE/PNG` (normalised to lower case), svg and text/html data, `srcset`, `<svg><a xlink:href>`, `<math>`, `<style>`/`url()`/`position:fixed`/`text-align:url()`, `<base>`, `<meta http-equiv>`, `<form action>`, object/embed/iframe srcdoc, `//evil.com` and `\\evil.com` (href and img src), nested broken tags (`<scr<script>ipt>`), noscript/select/mglyph mXSS shapes, rel/class attribute-injection. `sanitizeUrl` also rejects `//`, `\\`, control-char-prefixed and newline-split schemes.

## Developer deviations judged
- (a) Class allowance: exact Tailwind tokens on a/img (link and image classes) plus `language-[\w-]+` on code. Unlisted tokens such as `fixed inset-0` are stripped (verified). Styling-only, no script impact. Accepted.
- (b) rel keeps author's nofollow, always adds noopener noreferrer; target only `_blank`. Verified (`rel="nofollow' onmouseover=1"` is reduced to the safe default; `_top` removed). Accepted.
- (c) jest.config.ts: the transformIgnorePatterns change is limited to nested ESM htmlparser2 and its deps. xssCorpus.ts is excluded from discovery. The full suite ran 126 suites and every test file on main is still discovered. Accepted.
- (d) EditorPane: any description not equal to the editor's own last output is sanitised before entering the editor, so loaded and stored content is always sanitised. Editor output round-trips untouched, so there is no keystroke reset. Everything is sanitised again server-side on save. Accepted.
- (e) `escapeAttrUrl` escapes `"`, `'`, `<` and `>`. A bare `&` in a double-quoted attribute cannot break out. The only user-influenced URL values are reset/verification tokens and env URLs. Accepted.
- (f) Text fallback decodes only the five entities escapeHtml emits, in a single pass, and is used only for the `text` (text/plain) part. The HTML body is never derived from it. Accepted.

## Other checks
- Guard test (noRawHtmlSinks): the allowlist is the exact SafeHtml line plus the exact JSON-LD line. The self-test shows an offending string is reported and the allowance does not extend to other files. JSON-LD `<` is escaped to `<`.
- Write-time sanitising: job-ready CV topics are written via lib/jobReady stores, not createTopic (the only callers of createTopic/updateTopic are TopicsEditView). The isCvTopicUnedited hash comparison is unaffected. Feedback h2/h3 markup and cvPlanner `escapeHtml` re-export are covered by the compat tests.
- RagChatWidget: unsafe URLs render as a span with no href; http, https and relative links are unchanged with rel noopener noreferrer.
- Dependency: sanitize-html is pinned at exactly 2.18.2 and @types/sanitize-html at 2.16.2. The lockfile adds the sanitize-html tree (nested htmlparser2 12 and friends), launder, parse-srcset, dayjs and is-plain-object, and bumps nanoid 3.3.11 to 3.3.20 and postcss 8.5.6 to 8.5.34. These are legitimate transitive bumps.

## Acceptance Criteria
- [x] sanitizeHtml removes script/iframe/object/embed/form/style/svg/math and on* attributes - `lib/security/sanitizeHtml.ts:30-77`, tests in `lib/security/__tests__/sanitizeHtml.test.ts`
- [x] Unsafe schemes removed; raster base64 data: only on img src - `lib/security/sanitizeHtml.ts:17,52-53,67-75`
- [x] Only text-align left/center/right/justify survives - `lib/security/sanitizeHtml.ts:49-51`
- [x] a gets rel noopener noreferrer; target only _blank - `lib/security/sanitizeHtml.ts:60-66`
- [x] Editor output unchanged - compat tests in `sanitizeHtml.test.ts`
- [x] TopicReader and SharedTopicReader neutralise XSS - `app/topics/components/TopicReader.tsx`, `SharedTopicReader.tsx` (via `app/components/SafeHtml.tsx:15-19`); tests in both reader test files
- [x] "No description" empty state preserved - both reader tests
- [x] createTopic/updateTopic persist sanitised description - `app/actions.ts:1052,1182`; `app/__tests__/topic-actions.sanitize.test.ts`
- [x] Email values escaped - `lib/email.ts` (escapeHtml/escapeAttrUrl throughout); `lib/__tests__/email.escape.test.ts`
- [x] RagChatWidget unsafe sources render as plain text - `app/components/RagChatWidget.tsx:116-133`; `RagChatWidget.test.tsx`
- [x] stripHtml documented and pinned by the guard - `lib/home/summary.ts:75-79`, `noRawHtmlSinks.test.ts`
- [x] Notes/tasks render as text - `app/audio-notes/__tests__/page.text-rendering.test.tsx`, `app/crud/__tests__/page.text-rendering.test.tsx`
- [x] Source-scan guard - `lib/security/__tests__/noRawHtmlSinks.test.ts`
- [x] JSON-LD exception - `app/layout.tsx:186-191`
- [x] tsc, jest and build pass

## Known issues
None blocking. Residual notes: CSP is an out-of-scope follow-up, documented in SECURITY_NOTES.md. `text-align:center !important` survives (harmless).
