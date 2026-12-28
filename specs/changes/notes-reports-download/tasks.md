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
