# Tasks: notes-reports-download

## Implementation Checklist
- [ ] Add `downloads.enabled` to lib/featureFlags.ts; label it in lib/admin/flagMeta.ts
- [ ] Add lib/export/enabled.ts
- [ ] Add `jszip` to package.json dependencies
- [ ] Add lib/export/markdown.ts (escaping, front matter, plain-text note renderer)
- [ ] Add HTML-to-Markdown topic renderer to lib/export/markdown.ts
- [ ] Add interview, learning plan and report card Markdown renderers
- [ ] Add lib/export/paths.ts (safe names, dedupe, tree)
- [ ] Add lib/export/data.ts (user-scoped reads)
- [ ] Add lib/export/zip.ts (streaming)
- [ ] Add lib/export/guard.ts (flag, auth, cross-site, rate limit, headers)
- [ ] Add route app/api/export/notes/[id]
- [ ] Add route app/api/export/topics/[id]
- [ ] Add route app/api/export/notes
- [ ] Add route app/api/export/all
- [ ] Update specs/changes/java-common-flag/roadmap.md (same commit as the routes)
- [ ] Add DownloadButton component
- [ ] Add PrintButton component
- [ ] Add app/reports/layout.tsx and print CSS; hide chat widget in print
- [ ] Add interview print page
- [ ] Add learning plan print page
- [ ] Add report card print page
- [ ] Audio Notes buttons
- [ ] Topic reader button
- [ ] Topic editor button
- [ ] Mock interview feedback/detail buttons
- [ ] Learning Plan tab link
- [ ] Profile "Your data" card
- [ ] Update FEATURE_FLAGS.md
- [ ] `npx tsc --noEmit`, `npm test`, `npm run build`; manual print check in Chrome and Safari

## Notes
- Do not reuse `getNotes`/`getTopics`: they return `[]` on failure.
- Do not reuse `listInterviewSessions` without raising its default limit of 20.
- Note `topicId` is stored as a string in Mongo; compare with `String()` on both sides.
- jszip and cheerio tests should use `@jest-environment node`; check `transformIgnorePatterns` in jest.config.ts if cheerio fails to load.
- Export routes must not be imported by client code.
