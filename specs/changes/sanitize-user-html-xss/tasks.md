# Tasks: sanitize-user-html-xss

## Implementation Checklist
- [x] Add `sanitize-html` (dependency) and `@types/sanitize-html` (devDependency); confirm it imports and runs under Jest (jsdom env) and `next build`.
- [x] Create `lib/security/escapeHtml.ts` (escape `& < > " '`); make `lib/jobReady/cvPlanner.ts` import and re-export it so existing callers/tests are unchanged.
- [x] Create `lib/security/sanitizeHtml.ts` with `sanitizeHtml` implementing the allowlist policy in design.md (tags, attributes, schemes, text-align-only styles, link rel/target transform, non-text-tag discard, null-safe, idempotent).
- [x] Add `sanitizeUrl` to `lib/security/sanitizeHtml.ts` (http/https/relative only, control-char/whitespace tolerant, returns null otherwise).
- [x] Create the shared XSS payload corpus fixture `lib/security/__tests__/xssCorpus.ts` (script, img onerror, svg onload, javascript: href, data: URL, iframe, style/expression, mixed-case, entity-encoded, null-byte/whitespace-split schemes, nested/malformed tags, mXSS-style noscript/style combos).
- [x] Create `app/components/SafeHtml.tsx` wrapping `sanitizeHtml`.
- [x] Replace the raw `dangerouslySetInnerHTML` in `TopicReader.tsx` `Description` with `SafeHtml`; show "No description" when the sanitised result is empty.
- [x] Replace the raw `dangerouslySetInnerHTML` in `SharedTopicReader.tsx` `Description` with `SafeHtml`; same empty handling.
- [x] Sanitise the `content` handed to `RichTextEditor` in `EditorPane.tsx`.
- [x] Sanitise `description` in `createTopic` and `updateTopic` in `app/actions.ts` before persisting.
- [x] Escape all interpolated user values in `sendTopicSharedEmail` (`lib/email.ts`).
- [x] Escape all interpolated user values in `sendFriendRequestEmail`.
- [x] Escape all interpolated user values in `sendTaskAssignedEmail` (title and description).
- [x] Make `sendEmail` text fallback robust (strip tags then decode only after escaping is applied upstream; no unescaped user HTML).
- [x] Gate `RagChatWidget` source `href` on `sanitizeUrl`.
- [x] Harden `app/layout.tsx` JSON-LD serialisation (`<` to `<`) and add a justification comment.
- [x] Add the doc comment on `stripHtml` in `lib/home/summary.ts`.
- [x] Write `lib/security/__tests__/sanitizeHtml.test.ts` (corpus + compat) per test.md.
- [x] Write `lib/security/__tests__/noRawHtmlSinks.test.ts` guard per test.md.
- [x] Write `app/components/__tests__/SafeHtml.test.tsx`.
- [x] Extend `TopicReader.test.tsx` and `SharedTopicReader.test.tsx` with XSS and compat cases.
- [x] Add server-action tests for write-time sanitising (createTopic/updateTopic).
- [x] Add `lib/__tests__/email.escape.test.ts`.
- [x] Add `RagChatWidget` unsafe-source-URL test.
- [x] Write Tiptap schema documentation test (headless editor with the same extensions) showing the schema alone is insufficient.
- [x] Add `SECURITY_NOTES.md` documenting policy, guard test, no-flag decision, and the CSP follow-up.
- [x] Run `npx tsc --noEmit`, `npm test`, `npm run build`.

## Notes
- Order: dependency -> escapeHtml -> sanitizeHtml/sanitizeUrl -> corpus -> SafeHtml -> readers/EditorPane -> actions -> email -> RagChatWidget/layout -> docs. Write the guard test last, once all raw sinks are converted, so it passes.
- Base64 images: the editor allows `data:` images (`allowBase64: true`) but the policy drops them. The developer must search the repo for flows creating them; if any exist, either allow only raster `data:image/{png,jpeg,gif,webp};base64,` or surface the change in the report. Never allow `data:image/svg+xml`.
- Match the existing Link `target`/class config in RichTextEditor when defining the `a` transform so legitimate output is unchanged.
- If `sanitize-html` fails to bundle for the client, use the documented fallback (DOMPurify + server jsdom), keeping the same exported API so no call sites change.
- `jsdom` is not a runtime dependency; do not rely on it in app code.
- Existing tests that assert raw description HTML in readers may need updates to match sanitised output (should be semantically identical).
