# Design: notes-reports-download

## Approach
Files (Markdown, ZIP) come from four GET route handlers under `app/api/export/`. Reports become PDFs through server-rendered print views under `app/reports/` and the browser's "Save as PDF". No server actions are added.

Data is read by a new server-only module `lib/export/data.ts` that queries Mongo directly, takes the session `userId` as its first argument, puts it in every filter, and lets errors throw. It does not call the list actions (they swallow errors) or the Java clients. The Java service writes to the same collections, so reads are correct with any `JAVA_API_*` area on.

## Format decision: print view, not server PDF
| Option | New weight | Vercel | Licence | Notes |
| ------ | ---------- | ------ | ------- | ----- |
| Print view + browser "Save as PDF" (chosen) | none | no server work | n/a | browser handles all scripts and fonts; one extra click |
| `@react-pdf/renderer` | large tree, fonts to bundle | works | MIT | non-Latin text needs registered fonts |
| Puppeteer + Chromium | very large binary | near function size limits | Apache-2.0 | slow cold starts |
| `pdfkit` | moderate | works | MIT | hand-built layout; built-in fonts are Latin only |

## Dependencies
- ZIP: `jszip` added to `package.json`. It is already installed (3.10.2, pulled in by `mammoth`), so nothing new ships. Licence "MIT OR GPL-3.0-or-later" (use under MIT). Pure JS, no native code.
- HTML to Markdown: a small walker using `cheerio` (already a direct dependency). No converter package, because escaping has to be controlled here (AC13).

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| lib/featureFlags.ts | modify | `downloads.enabled` |
| lib/admin/flagMeta.ts | modify | group label "Downloads" and flag label |
| lib/export/enabled.ts | new | resolved flag, mirroring lib/interview/roundsFlag.ts |
| lib/export/markdown.ts | new | escaping, front matter, note/topic/report renderers |
| lib/export/paths.ts | new | safe file names, dedupe, folder tree |
| lib/export/data.ts | new | user-scoped reads |
| lib/export/zip.ts | new | jszip to web ReadableStream |
| lib/export/guard.ts | new | flag, session, cross-site check, rate limit, headers |
| app/api/export/notes/[id]/route.ts | new | single note |
| app/api/export/topics/[id]/route.ts | new | single topic |
| app/api/export/notes/route.ts | new | notes ZIP |
| app/api/export/all/route.ts | new | all-data ZIP |
| app/components/DownloadButton.tsx | new | client: fetch, save blob, show error |
| app/components/PrintButton.tsx | new | client: `window.print()` |
| app/reports/layout.tsx | new | flag + session gate, noindex, light page |
| app/reports/interview/[id]/page.tsx | new | print view |
| app/reports/learning-plan/page.tsx | new | print view |
| app/reports/report-card/page.tsx | new | print view (own card via `getMyReportCard`) |
| app/profile/DownloadDataSection.tsx | new | "Your data" card (client) |
| app/profile/page.tsx | modify | render the section between CV and reminder cards |
| app/audio-notes/page.tsx | modify | list header, row and detail buttons (row button must `stopPropagation`) |
| app/topics/components/TopicReader.tsx | modify | Download in desktop and phone toolbars |
| app/topics/components/EditorPane.tsx | modify | Download when `mode === "edit"`; exports the saved version |
| app/mock-interview/MockInterviewApp.tsx | modify | Download PDF on feedback and detail screens |
| app/mock-interview/LearningPlanPanel.tsx | modify | Download PDF link |
| app/components/RagChatGate.tsx | modify | hide widget when printing |
| styles/globals.css | modify | `@media print` white background, black text |
| package.json, package-lock.json | modify | jszip |
| FEATURE_FLAGS.md | modify | document flag |
| specs/changes/java-common-flag/roadmap.md | modify | 4 route rows, counts, note on direct Mongo reads |

## Data Model
No new collections or fields. Rate-limit counters reuse `auth_rate_limits`.

| Collection | Filter | In all-data ZIP as |
| ---------- | ------ | ------------------ |
| notes, topics, subjects | `userId: ObjectId` | `notes/...` |
| interviewSessions | `userId: ObjectId` (all, no 20 limit) | `interviews/<date> <role>.md`; `resumeText` omitted |
| interviewInsights | `_id: ObjectId(userId)` | `learning-plan.md` |
| reportCards | `userId: ObjectId` | `report-card.md` |
| userResumes | `_id: ObjectId(userId)` | `resume.txt` |
| tasks | `userId` or `createdBy` equal to the user | `data/tasks.json` (tasks others created and assigned to the user are left out) |
| dailyPractice, dailyPracticeStreaks | `userId` / `_id: ObjectId` | `data/daily-practice.json` |
| interviewAnswerScores | `userId: ObjectId` | `data/answer-scores.json` |
| jobMatches | `_id: userId` (string) | `data/job-match.json` |
| rag_chat_sessions | `userId` (string) | `data/chat-history.json` |
| users | `_id`, projection `name, email, createdAt` only | `data/profile.json` |

JSON files are built by picking named fields, never by spreading documents. Excluded: `accounts`, `sessions`, `passwordResets`, `friendRequests`, `invites`, `sharedTopics`, analytics, AI usage and spend, rate limits.

## Server Actions / API
| Route | Auth required | Input | Output |
| ----- | ------------- | ----- | ------ |
| GET /api/export/notes/[id] | yes | note id | `text/markdown` attachment |
| GET /api/export/topics/[id] | yes | topic id | `text/markdown` attachment |
| GET /api/export/notes | yes | none | `application/zip` attachment |
| GET /api/export/all | yes | none | `application/zip` attachment |

Rules, in this order:
1. Flag off: 404.
2. No session: 401. The user id comes only from `auth()`; no query or body parameter is read.
3. `Sec-Fetch-Site: cross-site`: 403 (stops other sites from burning the user's quota).
4. Rate limit with `consumeAuthLimit`: bulk `export:bulk:<hashKey(userId)>` 5 per hour; single `export:one:<hashKey(userId)>` 60 per 10 minutes. Over limit: 429 with `Retry-After`. The limiter fails closed.
5. Id not 24 hex characters, or no document matching `{_id, userId}`: 404.
6. Read all data before responding; a failure gives 500 with a generic message. Log with `logError`, ids only.
7. More than 100 MB of source text: 413 with a clear message.

`export const runtime = "nodejs"`; `maxDuration = 60` on the ZIP routes. ZIP responses are streamed (`generateInternalStream` with pause/resume) because Vercel caps non-streamed function responses at about 4.5 MB and topic HTML can embed base64 images.

Headers: `Content-Disposition: attachment` with an ASCII `filename` and UTF-8 `filename*`, `Cache-Control: private, no-store`. File names: `<title>.md`, `denotes-notes-YYYY-MM-DD.zip`, `denotes-data-YYYY-MM-DD.zip`.

## Export safety (AC13)
- Every user or model string is escaped before it enters Markdown: `&` and `<` as entities; backslash-escape for `` \ ` * _ [ ] > # | ~ ! `` and for line-start list/heading markers. Newlines in plain text are kept as hard breaks.
- Front matter values are written with `JSON.stringify` (valid YAML), with `<` as `\u003c`. Dates are ISO 8601. Fields: title, type, subject, topic path, created, updated, id.
- Topic HTML: `sanitizeHtml` first, then walk the tree emitting Markdown only for known tags, escaping text nodes. Code blocks use a fence longer than any backtick run inside. Link targets pass `sanitizeUrl` (plus `mailto:`) and are percent-encoded for spaces, brackets and angle brackets. Base64 raster images stay inline; remote images become links.
- Names inside the ZIP: strip `/ \ : * ? " < > |` and control characters, trim dots and spaces, avoid Windows reserved names, cap at 80 characters, dedupe case-insensitively with ` (2)`. `_topic.md` is reserved.
- Folder tree: subject is the topic's own or nearest ancestor's (as in `lib/topics/tree.ts`); guard against parent cycles.
- Print views render text through React only. No `dangerouslySetInnerHTML` (the `lib/security/__tests__/noRawHtmlSinks.test.ts` guard stays green).

## UI
See `mockup.html` in this folder.
- `DownloadButton` (client): fetches the URL, saves the blob, disables while running, shows `role="alert"` text on failure. All buttons are hidden when `useFeatureFlags().downloads.enabled` is false.
- Profile "Your data" card: "Download all notes", "Download all my data", and links for learning plan and report card. `app/profile/page.tsx` is a client component and no new server action is wanted, so the card decides link visibility with the existing `getMyLearningPlan` and `getMyReportCardState` actions.
- Interview report: "Download PDF" opens `/reports/interview/<sessionId>` in a new tab.
- Print pages: Server Components, each calling `auth()` itself (not relying on the layout alone). Page `title` sets the suggested PDF name. Interview page also needs `interview.enabled`; learning plan needs `interview.learningPlan`; report card needs `isReportCardEnabled()` and an active card. Otherwise `notFound()`.
- No new navigation link.

## Java roadmap implications
No new server actions. Four new route files must be added to section 1.3 of the roadmap (the guard test `app/__tests__/java-roadmap.test.ts` checks them), assigned to slice S11 (after the data they read has moved). The roadmap should also record that `lib/export/data.ts` and `app/reports/*` read Mongo directly and must move to Java endpoints before Mongo access is retired; the guard test cannot catch page reads.

## Feature Flag / Env
`downloads.enabled` = `process.env.NEXT_PUBLIC_FF_DOWNLOADS === "true"` (default off), also switchable in `/admin/flags`. No other env vars.

## Amendment 2026-12-28: no feature flag
The owner removed the flag. This replaces the "Feature Flag / Env" section, rule 1 of the route checks, and the flag statements under Impacted Files and UI.

**Feature Flag / Env:** none. No new env vars.

| File | Change |
| ---- | ------ |
| lib/featureFlags.ts | remove the `downloads` group |
| lib/admin/flagMeta.ts | remove the "Downloads" group label and the `downloads.enabled` entry |
| FEATURE_FLAGS.md | remove the "Downloads" section |
| lib/export/enabled.ts | remove `isDownloadsEnabled`; keep `resolvedFlags`, which the print views still need for interview flags |
| lib/export/guard.ts | drop the flag check; order is now session, cross-site, rate limit, then lookup |
| app/reports/gate.ts | keep: it also checks the session and returns resolved flags. Drop only the downloads check |
| app/components/DownloadButton.tsx, app/components/ReportLink.tsx | drop the flag read and the `return null` |
| app/profile/DownloadDataSection.tsx | drop `enabled`; the card always renders, report links keep their existing conditions |

A `downloads.enabled` value saved in the database by a preview or local run is ignored and needs no migration. A `NEXT_PUBLIC_FF_DOWNLOADS` variable, if set anywhere, has no effect.

## Amendment 2026-12-28: PDF for notes and topic pages

### Approach
Two Server Component pages under `app/reports/`, built like the existing report views: `requireReportUser()` from `app/reports/gate.ts`, a user-scoped read, `notFound()`, `ReportShell` with its `PrintButton`. The existing `loadNote` and `loadTopic` in `lib/export/data.ts` already filter by `{_id, userId}`, validate the id and return subjects and topics, so no data layer change is needed. Subject and topic path come from `topicIndex` in `lib/export/paths.ts`, as in the export routes. No new dependency, server action or route handler.

### Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| app/reports/note/[id]/page.tsx | new | note print view |
| app/reports/topic/[id]/page.tsx | new | topic print view |
| app/components/ReportLink.tsx | modify | stop click propagation (note rows are clickable); 44px touch target like `DownloadButton`; optional short phone label with the full accessible name |
| app/components/DownloadButton.tsx | modify | only if needed for the short phone label; `.zip` buttons unchanged |
| app/audio-notes/page.tsx | modify | "Download PDF" in row and detail panel; relabel to "Download .md"; let the button groups wrap |
| app/topics/components/TopicReader.tsx | modify | both toolbars (desktop and phone dialog) |
| app/topics/components/EditorPane.tsx | modify | next to the existing button when `!isCreate`; shows the saved version |
| styles/globals.css | modify | print rules for rich text: wrap `pre`, images `max-width: 100%` and no break inside, links legible |

`app/reports/layout.tsx` (session gate, noindex, light page), `ReportShell.tsx`, `PrintButton.tsx` and `RagChatGate.tsx` (hidden in print) are reused unchanged.

### Page rules
- `ReportShell` title is the item's title, or "Untitled". `meta` joins, when present: subject, topic path (`a / b / c`), "created <date>", "updated <date>", using `formatReportDate`.
- `generateMetadata` returns the item title, which the browser suggests as the PDF file name. It must go through the same gate and lookup as the page.
- Note: sections "Summary", "Content", "Transcription", each only when non-empty, rendered as React text children with `whitespace-pre-wrap`. The fields match the Markdown export. Summary is shown even if audio summaries are switched off, as the export does. No feature flag check.
- Topic: render `topic.description` with `app/components/SafeHtml.tsx` (which calls `sanitizeHtml`), classes `prose max-w-none` without `dark:prose-invert`. No other raw-HTML sink, and no change to the allowlist in `lib/security/__tests__/noRawHtmlSinks.test.ts`. An empty description (`""` or `<p></p>`) shows "No description", as in the reader.
- Remote images in a topic load in the print view exactly as they do in the topic reader. The "no remote resource" rule in AC13 is about downloaded files.
- Do not catch read errors: they reach the Next.js error page (AC23).

### Server Actions / API
| Page | Auth required | Input | Output |
| ---- | ------------- | ----- | ------ |
| /reports/note/[id] | yes (redirect to /login) | note id, session user | print view or 404 |
| /reports/topic/[id] | yes (redirect to /login) | topic id, session user | print view or 404 |

The user id comes only from `auth()`. There is no `loading.tsx` under `app/reports/`; keep it that way so `notFound()` can still set the 404 status.

### Decision: no combined PDF of all notes
"Download all notes" remains the Markdown ZIP. A single print view of every note and topic has no size bound, would have to be built as one page in the browser (topic HTML can embed base64 images), and could fail on phones. Per-item PDF covers the request.

### Java roadmap
The guard test `app/__tests__/java-roadmap.test.ts` checks only server actions and `app/api` route handlers, so these pages need no roadmap row, the same as the existing report views. The roadmap already states that `lib/export/data.ts` and `app/reports/*` read Mongo directly and must move before Mongo access is retired; that covers the new pages. No roadmap edit.

### Feature Flag / Env
None.
