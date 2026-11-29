# Design: sanitize-user-html-xss

## Approach
Add one pure module, `lib/security/sanitizeHtml.ts`, built on **`sanitize-html`** (new dependency + `@types/sanitize-html` dev dependency). Justification: it is a pure-JS, htmlparser2-based allowlist sanitiser that runs identically on the server (SSR of client components, server actions), in the browser and in Jest/jsdom, with no `window`/DOM requirement. `isomorphic-dompurify` / DOMPurify on the server would pull `jsdom` into the Vercel serverless bundle (heavy, ESM/CJS friction, and `jsdom` is not a runtime dependency today); `cheerio` is already a dependency but is a parser, not a sanitiser, and a hand-rolled allowlist on top of it would be riskier than a maintained library. Developer must confirm `npm run build` succeeds and the client-bundle size increase is acceptable; fallback is DOMPurify guarded by `typeof window` plus a server-side `jsdom` instance (documented only as fallback).

Sanitising happens **at render time (mandatory, covers existing stored data) and at write time for topic descriptions (defence in depth)**. Write-time is limited to `createTopic`/`updateTopic` since topic description is the only field rendered as HTML; notes, tasks and others are plain text rendered as React text, so no write-time change there (avoids altering stored plain text such as `<` in a note). Idempotency of the sanitiser is a tested requirement so double sanitising is harmless.

A thin server/client-safe component `app/components/SafeHtml.tsx` wraps the sanitiser and is the only place besides the JSON-LD script allowed to use `dangerouslySetInnerHTML`. `TopicReader` and `SharedTopicReader` use `<SafeHtml html={topic.description} className=... />`. A source-scan Jest test enforces this.

Sanitiser policy:
- Allowed tags: `p, br, hr, h1, h2, h3, ul, ol, li, strong, b, em, i, u, s, strike, del, code, pre, blockquote, a, img, span, div`. (Editor emits `strong/em/u/s/code/pre>code/blockquote/hr/br`; extras `b,i,strike,del` tolerate pasted legacy content.)
- Allowed attributes: `a: href, rel, target`; `img: src, alt, title, width, height`; `code: class` limited to `language-[\w-]+` (code block language); `p,h1,h2,h3: style` (text-align only).
- `allowedSchemes: ['http','https','mailto']` for links; `allowedSchemesByTag.img: ['http','https','data']` with a `transformTags.img` guard; `allowProtocolRelative: false`; relative URLs allowed. **User decision (open point resolved):** embedded `data:` images are ALLOWED only for raster types `data:image/png`, `data:image/jpeg`, `data:image/gif` and `data:image/webp`, base64 only (`data:image/<type>;base64,<base64 chars>`), and only on `img src`, never on links. `data:image/svg+xml` and every other `data:` URL (any other mime type, non-base64, `data:text/html`, ...) are dropped, as are `data:` hrefs. Tab/CR/LF inside the URL and leading/trailing whitespace or control characters are normalised away before the check (as browsers do), the mime type is matched case-insensitively and re-emitted lower-case, and an `img` left without a `src` is removed. `sanitizeUrl` (RAG links) still allows only http/https/relative.
- `allowedStyles`: `'*': { 'text-align': [/^(left|center|right|justify)$/] }`.
- `disallowedTagsMode: 'discard'` with `nonTextTags` including `script, style, textarea, option` so their contents are removed rather than leaked as text; iframes, objects, embeds, forms, inputs, svg, math are not in the allowlist.
- `transformTags.a`: force `rel="noopener noreferrer"`; keep `target` only when exactly `_blank`, else delete it. Decision: keep existing editor behaviour (the Link extension config in RichTextEditor sets HTMLAttributes; developer must read lines ~193-199 and match its `target`), always with `rel`.
- Non-string / null / undefined input returns `""`. The function is idempotent.
- Also export `sanitizeUrl(url): string | null` (http/https/relative only; strips control characters/whitespace before scheme test) used by `RagChatWidget`, and `escapeHtml(text)` (reuse the one in `lib/jobReady/cvPlanner.ts`:116 by moving it into `lib/security/escapeHtml.ts` and re-exporting from cvPlanner to keep its imports and tests working).

Tiptap verification: tests feed hostile HTML through a headless `@tiptap/core` Editor built with the same extension list to document what the schema keeps (expected: scripts/handlers dropped, but `javascript:` link href and `data:` image src may survive), proving the schema is only a partial defence and that sanitising is still required. The editor's `content` prop in `EditorPane` is passed through `sanitizeHtml` before reaching Tiptap.

CSP (optional follow-up, NOT in scope): a header in `next.config.js` is risky because Next.js injects inline scripts for hydration and `app/layout.tsx` has an inline JSON-LD script; a safe policy needs per-request nonces via middleware and testing against Vercel Analytics, Google OAuth and the kokoro web worker/WASM. Record as follow-up; if done later start with `Content-Security-Policy-Report-Only`. Cheap safe headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`) may be added in the same follow-up.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| package.json / package-lock.json | modify | add `sanitize-html`; dev `@types/sanitize-html` |
| lib/security/sanitizeHtml.ts | add | `sanitizeHtml`, `sanitizeUrl` |
| lib/security/escapeHtml.ts | add | shared `escapeHtml` (text + attribute safe: & < > " ') |
| lib/jobReady/cvPlanner.ts | modify | import/re-export `escapeHtml` from the shared module (line ~116); behaviour unchanged |
| app/components/SafeHtml.tsx | add | renders sanitised HTML; sole allowed `dangerouslySetInnerHTML` wrapper; works in server and client components |
| app/topics/components/TopicReader.tsx | modify | `Description` (line ~86) uses `SafeHtml`; empty-after-sanitise falls back to "No description" |
| app/topics/components/SharedTopicReader.tsx | modify | same, `Description` (line ~59) |
| app/topics/components/EditorPane.tsx | modify | sanitise `formData.description` before passing as editor `content` (line ~243) |
| app/actions.ts | modify | `createTopic` (line ~1027) and `updateTopic` (line ~1157) store `sanitizeHtml(description)`; jobReady writers that insert HTML into topics (see lib/jobReady/feedbackStore.ts) already escape, leave as is, render-time covers them |
| lib/email.ts | modify | escape names, titles, task title/description, and attribute URLs with `escapeHtml`; improve text fallback so it does not rely on regex-stripping unescaped input |
| app/components/RagChatWidget.tsx | modify | `href` only when `sanitizeUrl(s.url)` is non-null |
| app/layout.tsx | modify | JSON-LD: `JSON.stringify(jsonLd).replace(/</g, "\\u003c")` plus comment justifying the exception |
| lib/home/summary.ts | modify | doc comment only: stripHtml output is plain text, never for raw-HTML sinks |
| lib/security/__tests__/sanitizeHtml.test.ts | add | corpus + compat tests |
| lib/security/__tests__/xssCorpus.ts | add | shared payload list (not a test file; excluded from Jest by name or placed in a `fixtures` folder) |
| lib/security/__tests__/noRawHtmlSinks.test.ts | add | source-scan guard |
| app/components/__tests__/SafeHtml.test.tsx | add | |
| app/topics/components/__tests__/TopicReader.test.tsx, SharedTopicReader.test.tsx | modify | add XSS + compat cases |
| app/__tests__/ (topic actions test) | add/modify | write-time sanitising |
| lib/__tests__/email.escape.test.ts | add | |
| app/components/__tests__/RagChatWidget.test.tsx | add/modify | unsafe source URL |
| SECURITY_NOTES.md (repo root, short) | add | documents sanitiser policy, guard test, CSP follow-up |

## Data Model
None. Existing `topics.description` documents are not migrated; they are sanitised on render. New writes store sanitised HTML.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `createTopic(formData)` (existing) | yes (`getCurrentUserId`) | `description` now passed through `sanitizeHtml` before insert | unchanged |
| `updateTopic(topicId, formData)` (existing) | yes | same | unchanged |
| `sendTopicSharedEmail`, `sendFriendRequestEmail`, `sendTaskAssignedEmail` (lib/email.ts) | n/a (called by authed actions) | all interpolated user strings escaped | unchanged |

No new routes or actions.

## UI
- New `SafeHtml` component (no `"use client"`; pure, usable from both). Props: `html: string`, `className?`, `data-testid?`. Output is a `<div>` with `dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}`.
- Readers keep their existing `prose` classes; no visual change for legitimate content.
- RagChatWidget: unsafe-URL sources render as a `<span>` with the title instead of `<a>`.

## Feature Flag / Env
None. No feature flag: this is a security fix and must not be disable-able. No new env vars.
