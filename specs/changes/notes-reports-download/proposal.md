# Proposal: notes-reports-download

## Problem Statement
Users cannot take their content out of denotes. Notes, topic pages, interview feedback, learning plans and practice history can only be read inside the app. The owner asked to "give users an option to download notes and reports".

## Goals
- Download a single note or a single topic page as Markdown.
- "Download all notes": a ZIP of Markdown files organised by subject and topic, with metadata.
- Save a mock interview report, the report card and the learning plan as PDF through a print view.
- "Download all my data": one ZIP with the user's own content and reports.
- Own data only, rate limited, safe to open, behind a flag that is off by default. *(Superseded on 2026-12-28, see Amendment.)*

## Non-Goals
- Server-generated PDF.
- Import, scheduled backups or emailed exports.
- Audio files: recordings are not stored (only the text transcription is), so there is nothing to download.
- Topics shared with the user by friends, the friends list, invites, and other people's contact details.
- Admin export of another user's data.
- Account deletion.
- New Java endpoints.
- A CSV or DOCX format.

## Acceptance Criteria
- [ ] AC1. With `downloads.enabled` off (the default), no download control appears, every `/api/export/*` route returns 404 and every `/reports/*` page returns not found. Turning the flag on in `/admin/flags` enables them. *(Superseded on 2026-12-28, see Amendment.)*
- [ ] AC2. A signed-out request to any `/api/export/*` route returns 401, and to any `/reports/*` page redirects to `/login`.
- [ ] AC3. On Audio Notes, each note in the list and the open note's detail panel has a "Download" button that saves one `.md` file with the title, created and updated dates, topic, subject, summary, content and transcription.
- [ ] AC4. The topic reader and the topic editor offer "Download" for the user's own saved topic, producing Markdown that keeps headings, lists, emphasis, code, quotes and links. It is not offered for topics shared by someone else.
- [ ] AC5. "Download all notes" (Audio Notes list header and Profile) saves a ZIP with `README.md`, one folder per subject, nested folders per topic and sub-topic holding `_topic.md` and that topic's notes, a `No subject` folder, and an `Unfiled` folder for notes with no (or a missing) topic. Every note and topic of the user appears exactly once, including duplicate titles.
- [ ] AC6. "Download all my data" on Profile saves a ZIP with the AC5 tree under `notes/`, plus interviews, learning plan, report card, resume text, tasks, daily practice history, interview answer scores, job match, AI chat history and basic profile. It contains no password hash, token, internal user id of anyone else, or another user's email.
- [ ] AC7. A completed mock interview with feedback has a "Download PDF" button (feedback screen and past-interview detail) opening a print view with role, date, difficulty, duration, score, summary, strengths, improvements and transcript.
- [ ] AC8. The learning plan has a print view, linked from the Learning Plan tab and Profile, shown only when a plan exists.
- [ ] AC9. A user with an active shared report card has a print view of it, linked from Profile. Users without one see no such link.
- [ ] AC10. The print views are light-themed and print without navigation, chat widget or buttons; "Print / Save as PDF" opens the browser print dialog.
- [ ] AC11. Using another user's note, topic or interview id, or a malformed id, gives the same "not found" result as a missing id. No file contains another user's content.
- [ ] AC12. More than 5 bulk downloads (notes ZIP and all-data ZIP combined) in an hour, or more than 60 single downloads in 10 minutes, returns 429 and the button shows a readable message.
- [ ] AC13. Opening any downloaded file runs no script and loads no remote resource automatically: HTML in user content is shown as text or removed, `javascript:`, `data:` (except base64 raster images) and `vbscript:` links are dropped, remote images become plain links, and titles cannot create paths outside the ZIP folders or inject front matter.
- [ ] AC14. If the data cannot be read, the user sees an error. An empty or partial file is never presented as a successful export.
- [ ] AC15. The new flag is documented in `FEATURE_FLAGS.md` and shown in the admin console, the four new route files are listed in the Java roadmap, and the Java roadmap guard test passes. *(Superseded on 2026-12-28, see Amendment.)*

## Background
- Notes (`notes`: title, content, summary, transcription, optional topicId) are plain text, shown only on `app/audio-notes/page.tsx`.
- Rich text lives in topic descriptions (Tiptap HTML, sanitised on display by `lib/security/sanitizeHtml.ts`). Topics have an optional `subjectId` and `parentTopicId`. This is why "all notes" includes topic pages: without them the export would miss most written content.
- Interview results are in `interviewSessions`, per-answer scores in `interviewAnswerScores`, the learning plan in `interviewInsights`, the report card in `reportCards` (exists only after the user shares it; public page `/u/<slug>`), daily practice in `dailyPractice` and `dailyPracticeStreaks`, the job match in `jobMatches`.
- The request mentions Upstash rate limiting. The repo uses Upstash only for Vector search. Rate limiting is the Mongo-backed `consumeAuthLimit` in `lib/security/authRateLimit.ts`, which this change reuses.
- `getNotes` / `getTopics` in `app/actions.ts` return `[]` on errors, so the export must not use them (AC14).

## Amendment 2026-12-28: no feature flag
The owner decided to "keep it feature flag free". This replaces the flag requirement above; it is an explicit exception to the project convention that every new feature gets a flag.

### Revised goal
- Own data only, rate limited and safe to open, always available to signed-in users.

### Revised acceptance criteria
- [ ] AC1 (revised). Downloads are always on for signed-in users. The download controls appear with no configuration, and no `downloads` flag, `NEXT_PUBLIC_FF_DOWNLOADS` variable or admin console entry exists. `/api/export/*` and `/reports/*` never refuse because of a downloads flag.
- [ ] AC15 (revised). `FEATURE_FLAGS.md` and the admin console have no downloads entry. The four route files stay listed in the Java roadmap, and the roadmap and flag metadata guard tests pass.

### Unchanged
- AC2 to AC14: sign-in requirement, own-data scoping, rate limits, safe file content and error handling.
- Existing feature flags still apply to the features they belong to: the interview report needs `interview.enabled`, the learning plan needs `interview.learningPlan`, and the report card needs `isReportCardEnabled()`. Single-item buttons appear only where their host screen is available.

### Consequences
- Merging makes the feature live immediately. There is no switch to turn it off; rolling back means reverting the merge or redeploying the previous build.

### Owner follow-up after merge
These were open in the reviewer's signoff and were to be done before turning the flag on. They now happen on the live site.
- Check the three print views through a real print dialog, including Safari: page breaks, fonts, and no navigation, chat widget or buttons on paper.
- On Vercel, download a large account's ZIP (over 4.5 MB) and confirm it streams completely. A preview deployment of the branch can be used for this before merging.

## Amendment 2026-12-28: PDF for notes and topic pages
The owner reported "I don't see a download button to convert and download notes as PDF" and approved a "Download PDF" option for notes and topic pages, next to the Markdown download. It uses the same approach as the report print views: a clean print view where the user chooses "Print / Save as PDF".

### Goals
- Save any of the user's own notes or topic pages as a PDF.
- Make the PDF option visible wherever the Markdown download already is.

### Non-Goals
- A server-generated PDF, any PDF library, or a one-click file download without the browser print dialog.
- A combined PDF of all notes. "Download all notes" stays a ZIP of Markdown files: one print view of a whole account could be hundreds of pages, slow or unable to render in the browser (topic pages can embed large images), and hard to use.
- A topic PDF that includes its sub-topics, linked topics or attached notes. One print view is one note or one topic page.
- PDF for topics shared with the user by friends.
- A feature flag (see the previous amendment).

### Acceptance criteria
- [ ] AC16. Every "Download" button for a single note (each row in the Audio Notes list and the note detail panel) and for the user's own saved topic (reader on desktop and phone, and topic editor) has a "Download PDF" link next to it that opens the print view in a new tab. Activating it in a note row does not also open or select the note. It is not offered for shared topics or while creating a topic.
- [ ] AC17. The single-item Markdown buttons read "Download .md", so the two formats can be told apart. On phone widths the two controls may show "PDF" and ".md", with the full names as accessible names.
- [ ] AC18. `/reports/note/<id>` shows the note's title, subject, topic path, created and updated dates, summary, content and transcription. Empty parts are left out. Content, summary and transcription are shown as text with line breaks kept: HTML or Markdown typed into a note is visible as typed and never interpreted.
- [ ] AC19. `/reports/topic/<id>` shows the topic's title, subject, topic path, created and updated dates and its description with the formatting of the topic reader (headings, lists, emphasis, code, quotes, links, images, alignment). The description is sanitised as in the reader: no script, event handler or unsafe link survives.
- [ ] AC20. Signed out, both views redirect to `/login`. Another user's id, a missing id and a malformed id all give the same "not found" (404) result, including for a topic that was shared with the user.
- [ ] AC21. Both views are black on white in every app theme, show no navigation, chat widget or buttons on paper, have a "Print / Save as PDF" button that opens the browser print dialog, and suggest a file name containing the note or topic title. Long code lines, long links and large images stay within the page width.
- [ ] AC22. "Download all notes" still saves only the ZIP of Markdown. No "all notes PDF" control exists.
- [ ] AC23. If the data cannot be read, the user sees an error page, never a blank or partial note that looks complete.

### Changes to earlier criteria
- AC3 and AC4: the button label "Download" becomes "Download .md". Behaviour is unchanged.
- AC10 and AC11 also apply to the two new views.
- AC12 rate limits cover the `/api/export/*` routes only. Print views are ordinary page views, like the existing report views, and are not counted.
