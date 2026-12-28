# Tasks: notes-reports-download

## Implementation Checklist
- [x] Add `downloads.enabled` to lib/featureFlags.ts; label it in lib/admin/flagMeta.ts
- [x] Add lib/export/enabled.ts
- [x] Add `jszip` to package.json dependencies
- [x] Add lib/export/markdown.ts (escaping, front matter, plain-text note renderer)
- [x] Add HTML-to-Markdown topic renderer to lib/export/markdown.ts
- [x] Add interview, learning plan and report card Markdown renderers
- [x] Add lib/export/paths.ts (safe names, dedupe, tree)
- [x] Add lib/export/data.ts (user-scoped reads)
- [x] Add lib/export/zip.ts (streaming)
- [x] Add lib/export/guard.ts (flag, auth, cross-site, rate limit, headers)
- [x] Add route app/api/export/notes/[id]
- [x] Add route app/api/export/topics/[id]
- [x] Add route app/api/export/notes
- [x] Add route app/api/export/all
- [x] Update specs/changes/java-common-flag/roadmap.md (same commit as the routes)
- [x] Add DownloadButton component
- [x] Add PrintButton component
- [x] Add app/reports/layout.tsx and print CSS; hide chat widget in print
- [x] Add interview print page
- [x] Add learning plan print page
- [x] Add report card print page
- [x] Audio Notes buttons
- [x] Topic reader button
- [x] Topic editor button
- [x] Mock interview feedback/detail buttons
- [x] Learning Plan tab link
- [x] Profile "Your data" card
- [x] Update FEATURE_FLAGS.md
- [ ] `npx tsc --noEmit`, `npm test`, `npm run build`; manual print check in Chrome and Safari

## Notes
- Do not reuse `getNotes`/`getTopics`: they return `[]` on failure.
- Do not reuse `listInterviewSessions` without raising its default limit of 20.
- Note `topicId` is stored as a string in Mongo; compare with `String()` on both sides.
- jszip and cheerio tests should use `@jest-environment node`; check `transformIgnorePatterns` in jest.config.ts if cheerio fails to load.
- Export routes must not be imported by client code.

## Amendment 2026-12-28: remove the feature flag
- [x] Remove the `downloads` group from lib/featureFlags.ts
- [x] Remove the Downloads group label and flag entry from lib/admin/flagMeta.ts
- [x] Remove `isDownloadsEnabled` from lib/export/enabled.ts (keep `resolvedFlags`) and its call in lib/export/guard.ts; fix the order comment
- [x] Remove the downloads check from app/reports/gate.ts (keep the session check and resolved flags)
- [x] Remove the flag gating from DownloadButton and ReportLink and update their comments
- [x] Remove the flag gating from app/profile/DownloadDataSection.tsx
- [x] Remove the Downloads section from FEATURE_FLAGS.md
- [x] Update tests as listed in test.md
- [x] Search app/ and lib/ for `downloads` flag reads and `FF_DOWNLOADS`; none may remain
- [ ] `npx tsc --noEmit`, `npm test`, `npm run build`
- [ ] Reviewer re-run: signoff.md covers the flagged version only

The manual print check and the Vercel large-ZIP check are owner follow-ups after merge (see proposal.md), not implementation tasks. This also covers the unticked print check in the last task of the original list.

## Amendment 2026-12-28: PDF for notes and topic pages
- [ ] Add app/reports/note/[id]/page.tsx (gate, `loadNote`, `ReportShell`, metadata title)
- [ ] Add app/reports/__tests__/noteTopic.test.tsx: note cases (content, text-only rendering, 404s, redirect, read error)
- [ ] Add app/reports/topic/[id]/page.tsx (gate, `loadTopic`, `SafeHtml`, metadata title)
- [ ] Extend app/reports/__tests__/noteTopic.test.tsx: topic cases (formatting, XSS corpus, shared and foreign ids)
- [ ] Add print rules for rich text to styles/globals.css
- [ ] ReportLink: stop propagation, touch target, short phone label; test in app/components/__tests__/ReportLink.test.tsx
- [ ] Audio Notes: "Download PDF" in row and detail panel, relabel "Download .md"; update app/audio-notes/__tests__/page.download.test.tsx
- [ ] Topic reader: add link to desktop and phone toolbars, relabel; update TopicReader.test.tsx
- [ ] Topic editor: add link, relabel; update EditorPane.test.tsx
- [ ] `npx tsc --noEmit`, `npm test`, `npm run build`
- [ ] Reviewer re-run: signoff.md does not cover this amendment

### Notes
- Pages before buttons, so no link points at a missing route.
- Owner follow-up: check both new views in a real print dialog, including Safari, with a long topic holding a code block and a large image.
