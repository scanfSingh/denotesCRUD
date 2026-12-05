# Proposal: job-ready-report-card

## Problem Statement
A user who reaches the "Job ready" verdict (average of last 5 completed mock interviews >= 8) has no way to show it to anyone. Job-ready users want to share a trustworthy, recruiter-friendly proof on LinkedIn, which also gives denotes organic reach. Scores are AI-generated server-side and cannot be edited by the candidate, so a public snapshot is credible.

## Goals
- A job-ready user can publish a public "report card" at `/u/<slug>` and share it on LinkedIn (share link, Add-to-profile certification link, downloadable image).
- Sharing is opt-in, privacy-preserving (no email, answers or userId ever public) and revocable at any time.
- LinkedIn/Twitter previews show a 1200x627 minimal image generated per card.
- The public page and image are reachable without login and are rate limited per IP.

## Non-Goals
- CV download for recruiters (see Background: the app stores only extracted text, no file; the checkbox and button are dropped from this change).
- Recruiter accounts, search, or a directory of cards; search-engine indexing (pages are `noindex`).
- Auto-refreshing a card when new interviews are completed (it is a snapshot; the user re-shares to update).
- Any change to how verdicts or scores are computed.
- A new account-deletion feature (none exists today; see Background).

## Acceptance Criteria
- [ ] On the signed-in home JobReadyCard, a "Share my report card" button appears only when `computeJobReadyVerdict(trend).status === "ready"` (and the feature flag is on); it is absent for "not-ready", "insufficient", loading and error states.
- [ ] Clicking it opens a dialog (`role="dialog"`, `aria-modal`, labelled title, focus moved in, Escape closes, focus returns to the trigger) with a small preview and fields: name display (Full name / First name + last initial / First name only), "Show Open to work to recruiters" checkbox, "Location & availability" text (max 80 chars), "LinkedIn profile (for Contact)" URL, and the privacy note "Anyone with the link can see this card. Your email and interview answers are never shown. You can stop sharing any time." (no CV clause, since CV download is out of scope).
- [ ] There is no "Let recruiters download my CV" checkbox and no "Download CV" button anywhere.
- [ ] The LinkedIn URL is accepted only if it matches `https://(www.)linkedin.com/in/<handle>` (empty allowed); anything else shows an inline error and is rejected server-side. Location is rejected above 80 characters.
- [ ] Saving calls a server action that requires a signed-in user, recomputes the verdict server-side from stored interview data, and refuses with an error unless status is "ready".
- [ ] The snapshot is stored in the `reportCards` collection, one per user: re-sharing updates the same document and the slug stays unchanged; the slug is unguessable (name-based prefix + random suffix) and unique (unique index on `slug`, unique index on `userId`).
- [ ] The snapshot contains display name (per chosen format), role, difficulty, displayAverage, last 5 scores with dates, skill levels per covered CV topic (Expert >= 9, Strong >= 8, Good >= 7, below 7 omitted, top 6 by score), interviews count, questions count, improving flag (true only when the last 5 scores are strictly increasing oldest to newest), open-to-work fields, LinkedIn URL, createdAt/updatedAt and active flag.
- [ ] After sharing, the dialog offers: Share on LinkedIn (`https://www.linkedin.com/sharing/share-offsite/?url=<encoded profile url>`), Copy link (clipboard, with "Copied" feedback), Download image (the OG image URL), Add to LinkedIn profile (`https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=Job%20Ready%20%E2%80%93%20<role>&organizationName=denotes&issueYear=..&issueMonth=..&certUrl=<profile url>&certId=<slug>`) and Stop sharing; all controls have visible labels and >= 44px targets.
- [ ] "Stop sharing" sets the card inactive (after the user's action succeeds, the dialog reverts to the not-shared state); `/u/<slug>` then returns 404 with the text "This report is no longer shared". A missing slug behaves identically. Re-sharing re-activates the same slug.
- [ ] `/u/<slug>` works without login, is server-rendered, has `robots: noindex, nofollow`, and renders: header (logo + profile URL), initials avatar, "Job ready / Verified - <date>" badge, name, "<Role>, ready for <difficulty> roles", optional "Open to work - <location & availability>", big "<score> / 10 interview score", "Contact <first name> on LinkedIn" button only when a LinkedIn URL exists, "Skills proven in interviews" pills with level chips and legend, "Interview record" line (the "improved every round" text only when the improving flag is true) with the last 5 scores as dated bars, "How this is scored" text, and a "Preparing for interviews? Try denotes free" link.
- [ ] Page metadata includes Open Graph and Twitter `summary_large_image` tags whose image is `/u/<slug>/opengraph-image`; that route returns a 1200x627 PNG built with `next/og` `ImageResponse` in the minimal design (shield badge, "VERIFIED JOB READY", name, "<Role> - <score>/10", "denotes - tap to see the full report"), and 404 for missing/stopped cards.
- [ ] No public output (page HTML, metadata, OG image inputs, any public response) contains the user's email, interview answers/questions, or userId/`_id`.
- [ ] The public page and the OG image route apply a per-IP rate limit via `consumeAuthLimit`/`hashKey` (`lib/security/authRateLimit.ts`); the OG route responds 429 when exceeded and the page shows a "Too many requests" notice (not the card).
- [ ] Deleting a user's account data removes their report card (`deleteReportCardForUser`), and the helper is called from the account-deletion path (see design for the current absence of one).
- [ ] The whole feature is behind `jobReady.reportCard` (env `NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD`, default on); when off, the button is hidden, the actions refuse, and `/u/<slug>` and its image 404.
- [ ] Styling: dark slate theme, and where classes would be lost in the mono theme the public page uses solid colours (the Tailwind `mono:` variant is not used); focus rings visible.
- [ ] CSP is unchanged and sufficient (LinkedIn links are plain navigations; clipboard needs no CSP entry); `FEATURE_FLAGS.md` documents the flag.

## Background
- Verdict: `computeJobReadyVerdict` in `lib/interview/jobReadyVerdict.ts` returns `status`, `lastFive` (TrendPoint: sessionId, role, difficulty, score, completedAt), `displayAverage`.
- Trend source: `getCompletedSessionScores(userId)` in `lib/interview/store.ts`; per-answer scores in `lib/interview/answerScoreStore.ts` (`interviewAnswerScores`: contains question/answer text, which must never be copied into the snapshot); CV topic stats via `computeCvStats`/`buildReadiness` in `lib/jobReady/readiness.ts` and `listCvTopicsForMatching` in `lib/jobReady/cvTopicStore.ts`.
- CV storage: `lib/interview/resumeStore.ts` (`userResumes`) stores only `resumeText`, `resumeFileName`, size and hash, not the file. There is nothing to download, so CV download is excluded.
- Account deletion: there is no user-facing delete-account feature in the repo (only `lib/auth.ts` removes an unverified user when re-registering, and `app/job-ready-actions.ts` `deleteMyCv` removes the CV). We add `deleteReportCardForUser` and hook it into that unverified-replacement removal (the only place a user document is deleted) so any future delete-account path has a ready helper.
- No `middleware.ts` exists; auth is enforced per page via `ProtectedRoute`/session checks, so `/u/*` is public as long as it does not use `ProtectedRoute`. The root layout sets `robots.index: true` and `force-dynamic`; the public page overrides robots.
- Rate limiter: `consumeAuthLimit(key, limit, windowMs)` + `hashKey` in `lib/security/authRateLimit.ts` (fail closed, hashed keys); IP is read from `x-forwarded-for` like `resendVerificationEmail` in `app/actions.ts`.
- Existing public-page precedent: `app/invite/[token]/page.tsx` (noindex metadata, `force-dynamic`); OG precedent: `app/opengraph-image.tsx` (edge runtime; ours must use the Node runtime for MongoDB).
