# Test Plan: notes-reports-download

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Flag off by default | default false; routes 404; pages notFound; buttons absent; admin override enables | lib/export/__tests__/guard.test.ts | featureFlagOverrides, auth |
| 2 | Signed out | 401 on each route; pages redirect to /login | lib/export/__tests__/guard.test.ts, app/reports/__tests__/pages.test.tsx | auth, next/navigation |
| 3 | Single note | file holds every field and front matter; buttons in row and detail; row click not triggered | app/api/export/__tests__/notes.test.ts, app/audio-notes/__tests__/page.download.test.tsx | mongodb, auth, fetch |
| 4 | Single topic | headings, lists, emphasis, code, quote, link survive; no button for shared topic | lib/export/__tests__/markdown.test.ts, app/topics/components/__tests__/TopicReader.test.tsx, EditorPane.test.tsx | fetch |
| 5 | Notes ZIP | unzip: exact folder layout; duplicates, orphan topicId, nested and cyclic parents; each item once | app/api/export/__tests__/notesZip.test.ts | mongodb, auth |
| 6 | All-data ZIP | expected entries; sentinel password hash, token and other-user email absent | app/api/export/__tests__/all.test.ts | mongodb, auth |
| 7 | Interview report | page shows all sections; button on feedback and detail screens | app/reports/__tests__/interview.test.tsx, app/mock-interview/__tests__/page.download.test.tsx | mongodb, auth |
| 8 | Learning plan | page content; link only when plan exists | app/reports/__tests__/learningPlan.test.tsx, app/profile/__tests__/DownloadDataSection.test.tsx | mongodb, actions |
| 9 | Report card | active card renders; none or inactive: notFound and no link | app/reports/__tests__/reportCard.test.tsx, DownloadDataSection.test.tsx | mongodb, auth, actions |
| 10 | Print behaviour | Print button calls window.print and has print:hidden | app/components/__tests__/PrintButton.test.tsx | window.print |
| 11 | Own data only | every collection filter in data.ts contains the session user; foreign and bad ids 404; `?userId=` ignored | lib/export/__tests__/data.test.ts, app/api/export/__tests__/isolation.test.ts | mongodb, auth |
| 12 | Rate limits | 6th bulk call 429 with shared bucket; single limit; limiter error denies; button shows message; cross-site 403 | lib/export/__tests__/guard.test.ts, app/components/__tests__/DownloadButton.test.tsx | authRateLimit, fetch |
| 13 | Safe files | run lib/security/__tests__/xssCorpus.ts through note, topic, title and report renderers: no raw tag, unsafe scheme or remote image; traversal titles; front matter injection; backtick fences | lib/export/__tests__/safety.test.ts, paths.test.ts | none |
| 14 | No silent empty export | a rejected query gives 500 and no attachment; oversize gives 413 | app/api/export/__tests__/errors.test.ts | mongodb |
| 15 | Docs and guards | flag documented; flagMeta and roadmap guards pass | lib/admin/__tests__/flagMeta.test.ts, app/__tests__/java-roadmap.test.ts | none |

## Notes
- The real print/PDF appearance (page breaks, no navigation, fonts) cannot be unit tested: check manually in Chrome and Safari.
- Streaming past Vercel's response limit can only be confirmed on a preview deployment with a large account.

## Amendment 2026-12-28: no feature flag
Rows 1 and 15 above are replaced. All other rows stand, without their flag setup.

| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Always on for signed-in users | with no downloads flag in the flag data: routes serve a signed-in user, print pages render, buttons and the Profile card show | lib/export/__tests__/guard.test.ts, app/reports/__tests__/pages.test.tsx, component tests | auth, mongodb, featureFlagOverrides |
| 15 | Docs and guards | flagMeta and roadmap guards pass | lib/admin/__tests__/flagMeta.test.ts, app/__tests__/java-roadmap.test.ts | none |

Test changes:
- Delete the flag-off and default-off cases in lib/export/__tests__/guard.test.ts, app/reports/__tests__/pages.test.tsx, app/components/__tests__/DownloadButton.test.tsx, app/profile/__tests__/DownloadDataSection.test.tsx and app/audio-notes/__tests__/page.download.test.tsx.
- Remove `downloads` mocks there and in app/api/export/__tests__/routes.test.ts, app/mock-interview/__tests__/page.download.test.tsx, app/topics/components/__tests__/TopicReader.test.tsx and EditorPane.test.tsx.
- Keep the assertions that hide buttons for reasons other than the flag (for example, no download while creating a topic), and the tests for interview, learning plan and report card gating.
- The signed-out 401 and redirect tests must still pass unchanged in behaviour.

Manual, owner, after merge: real print dialog including Safari; large-ZIP streaming on Vercel.

## Amendment 2026-12-28: PDF for notes and topic pages
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 16 | PDF link beside each single download | link "Download PDF" with the right `href` and `target="_blank"` in note row, detail panel, both reader toolbars and editor; row click not triggered; absent for shared topic and while creating | app/audio-notes/__tests__/page.download.test.tsx, TopicReader.test.tsx, EditorPane.test.tsx, app/components/__tests__/ReportLink.test.tsx | fetch, actions |
| 17 | Format labels | button accessible name "Download .md" at each single-item place | same component tests | fetch |
| 18 | Note view | all fields and meta shown; empty sections absent; `<script>`, `<img onerror>` and Markdown appear as literal text with no such element | app/reports/__tests__/noteTopic.test.tsx | mongodb, auth, next/navigation |
| 19 | Topic view | formatting elements present; lib/security/__tests__/xssCorpus.ts leaves no script, handler or unsafe URL; empty description message | app/reports/__tests__/noteTopic.test.tsx | mongodb, auth |
| 20 | Own data only | signed out redirects; foreign, missing, bad and shared-with-me ids give notFound, also from `generateMetadata` | app/reports/__tests__/noteTopic.test.tsx | mongodb, auth, next/navigation |
| 21 | Print behaviour | Print button present; `generateMetadata` title contains the item title | app/reports/__tests__/noteTopic.test.tsx | mongodb, auth |
| 22 | No combined PDF | notes header and Profile card have the ZIP button and no all-notes PDF link | page.download.test.tsx, app/profile/__tests__/DownloadDataSection.test.tsx | fetch |
| 23 | Read failure | a rejected query makes the page throw, not render | app/reports/__tests__/noteTopic.test.tsx | mongodb |

`lib/security/__tests__/noRawHtmlSinks.test.ts` must pass unchanged. Existing queries for a button named "Download" must be updated to "Download .md".

Not unit-testable, check manually: light appearance in every theme, hidden chrome on paper, wrapping and image sizing within the page (AC21), and the real 404 status in a running build.
