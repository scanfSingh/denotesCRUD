# Proposal: sanitize-user-html-xss

## Problem Statement
Topic descriptions are stored as Tiptap HTML and rendered with `dangerouslySetInnerHTML` and no sanitisation in `app/topics/components/TopicReader.tsx` and `app/topics/components/SharedTopicReader.tsx`. A friend can share a topic whose description contains `<script>`, `<img onerror=...>`, `javascript:` links etc. and it executes in the recipient's session (stored XSS). The server stores `description` verbatim (`createTopic` / `updateTopic` in `app/actions.ts`), so already-stored data may be malicious and a render-time fix is mandatory. Separately, `lib/email.ts` interpolates user-controlled strings (topic titles, names, task title/description) into HTML emails without escaping (HTML injection / phishing content in mail), and the RAG chat widget renders `href={s.url}` without a scheme check.

## Goals
- One shared, SSR/client/Jest-compatible HTML sanitiser used by every site that renders user-authored HTML.
- Normal editor output (headings 1-3, paragraphs, lists, bold/italic/underline/strike, code, code blocks, blockquote, hr, br, links, text-align, images) renders unchanged, including job-ready "Interview feedback" h2/h3 markers.
- Defence-in-depth: sanitise topic descriptions at write time, escape user content in emails, allow only safe URL schemes for RAG source links.
- A guard test that fails when any new `dangerouslySetInnerHTML` (or other raw-HTML sink) bypasses the sanitiser.
- A real XSS payload corpus tested against the sanitiser and each render site.

## Non-Goals
- No feature flag (security fix; always on). Recorded explicitly.
- No data migration of stored descriptions (render-time sanitising covers existing data).
- Content-Security-Policy header: optional follow-up only (see design.md); not required for sign-off.
- No change to the Tiptap editor UI or its extensions.
- No markdown rendering is introduced.

## Acceptance Criteria
- [ ] `lib/security/sanitizeHtml.ts` exports `sanitizeHtml(html)`; it removes `<script>`, `<iframe>`, `<object>`, `<embed>`, `<form>`/inputs, `<style>`, `<svg>`/`<math>`, and all `on*` attributes from any input.
- [ ] `javascript:`, `vbscript:` and `data:` URLs (including mixed-case, entity-encoded and whitespace/control-character variants) are removed from `href` and `src`; only `http`, `https`, `mailto` and relative URLs survive. Images: `http`, `https`, relative, plus embedded base64 raster `data:image/png|jpeg|gif|webp;base64,...` on `img src` only (user decision); `data:image/svg+xml`, every other `data:` URL and any `data:` on links are removed.
- [ ] Only `text-align: left|center|right|justify` survives in `style`; any other style declaration (`expression(...)`, `url(...)`, `position:fixed`, ...) is dropped.
- [ ] Every `<a>` that survives has `rel="noopener noreferrer"`; `target` is kept only as `_blank` (otherwise removed).
- [ ] Representative editor output (every node/mark above, text-align, link, image, code block with language class, job-ready feedback `<hr><h2>Interview feedback</h2><h3>...</h3><ul>...`) is returned semantically unchanged.
- [ ] A topic in `TopicReader` whose description contains script/event-handler markup renders the safe formatting but no script element, no `on*` attribute and no `javascript:` href in the DOM.
- [ ] The same holds for `SharedTopicReader` (the friend-shared path).
- [ ] The "No description" empty-state still shows for empty / `<p></p>` descriptions and for descriptions that sanitise to empty.
- [ ] `createTopic` and `updateTopic` persist the sanitised description (write-time defence in depth); other fields are unchanged.
- [ ] All user-controlled values in `lib/email.ts` templates (recipient/sender names, topic titles, task title/description) are HTML-escaped; URLs built from env/tokens are attribute-escaped.
- [ ] `RagChatWidget` source links render an `href` only for http/https/relative URLs; other schemes render as plain text with no `href`.
- [ ] `lib/home/summary.ts` `stripHtml` output is only ever rendered as React text (verified, no raw-HTML sink), and a test pins that `stripHtml("<script>alert(1)</script>x")` output is never used with `dangerouslySetInnerHTML` (covered by the guard test).
- [ ] Notes (`note.content`, `note.summary`), audio transcripts / processed notes, task descriptions, interview feedback/tips and RAG chat answers are confirmed to render only as React text nodes (no raw-HTML sink); documented in design.md and enforced by the guard test.
- [ ] A source-scan test fails if any `dangerouslySetInnerHTML`, `innerHTML =`, `outerHTML`, `insertAdjacentHTML` or `document.write` appears in non-test source outside the allowlist (`SafeHtml` component, the static JSON-LD script in `app/layout.tsx`).
- [ ] `app/layout.tsx` JSON-LD script is a justified exception: its payload is a static module-level object (no user input) and `<` is escaped to `<` when serialised.
- [ ] `npx tsc --noEmit`, `npm test` and `npm run build` pass.

## Background
Render-site audit (grep over `app/`, `lib/`, excluding tests):
- `app/topics/components/TopicReader.tsx:89` and `SharedTopicReader.tsx:62`: `dangerouslySetInnerHTML={{ __html: topic.description }}` unsanitised. Both are `"use client"` components (still SSR-rendered, so the sanitiser must not need `window`).
- `app/layout.tsx:188`: `JSON.stringify(jsonLd)` where `jsonLd` is a static constant at line 141. Not user content; safe, but gets `<` escaping and an allowlist entry.
- No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `srcDoc`, or markdown-to-HTML library exists in source.
- Tiptap `RichTextEditor` (`app/components/RichTextEditor.tsx`): StarterKit headings [1,2,3], Link (`openOnClick: false`), Underline, TextAlign (heading, paragraph), Placeholder, Image (`allowBase64: true`). Tiptap parses `content` through its ProseMirror schema, which drops unknown tags/attributes, so the editor is a partial defence; but `Image` with `allowBase64`, and Link href values like `javascript:` are schema-valid, and Link's default protocol validation is version dependent. The edit path is therefore also covered by sanitising the string before passing it to the editor (EditorPane) as cheap defence in depth, and the server persists only sanitised output.
- Notes: `app/audio-notes/page.tsx` renders `{note.content}` and `{note.summary}` as React text (escaped). Audio transcripts and processed notes flow into the same fields. Safe.
- Task descriptions: `app/crud/page.tsx` renders `task.description` as React text. Safe in the DOM, unsafe in email (see below).
- Home excerpts: `stripHtml` (`lib/home/summary.ts:76`) is a regex tag-stripper that decodes `&lt;` into `<`. Its output is only used as React text so it is not an XSS sink, but its output must never be fed to a raw-HTML sink; the guard test and a doc comment pin this.
- Job-ready generated topics and appended interview feedback (`lib/jobReady/cvPlanner.ts` `escapeHtml`, `lib/jobReady/feedbackSection.ts`) escape at write time and produce `<hr><h2>Interview feedback</h2><h3>...` markup, which flows into topic description and therefore through the same readers; render-time sanitising applies and must preserve these tags.
- RAG chat (`app/components/RagChatWidget.tsx`): answer text is React text; source `href={s.url}` comes from ingested content (`lib/rag/pipeline.ts`, public docs fetched by URL in `lib/rag/loader.ts`), so a `javascript:` URL is possible in principle.
- Mock interview feedback panels (`app/mock-interview/ProgressPanel.tsx`, `LearningPlanPanel.tsx`) render as React text.
- `lib/email.ts`: `sendTopicSharedEmail`, `sendFriendRequestEmail`, `sendTaskAssignedEmail` interpolate `recipientName`, `sharerName`, `senderName`, topic titles, task title/description raw into HTML; `sendEmail` also derives the text fallback with a naive tag-strip regex.
- No HTML sanitiser dependency exists in `package.json`. `jsdom` 26 exists in `node_modules` only transitively via Jest; `cheerio`/`htmlparser2`/`parse5` are present (cheerio is a direct dependency).
