# Proposal: guest-home-guide

## Problem Statement
The signed-out home page (`app/components/home/GuestHome.tsx`, from `home-guest-redesign`) sells a feature list ("Everything for learning in one place") but does not tell a new visitor what to do. The app's core journey (create account, upload CV, study CV topics, practise mock interviews, get feedback and a job-ready verdict) lives across Home, Topics, Profile and Mock interview, and a first-time visitor cannot see it. We want the page to guide a new user step by step and show what the key screens look like, without overclaiming when features are switched off.

## Goals
- Lead with the job-ready outcome and a 5-step "How it works" walkthrough.
- Show three example screens ("What you'll see"): topics from a CV, interview feedback, the "Not job ready yet" chart.
- Answer the first questions in a short FAQ (CV needed? how is job ready decided? what happens to my CV?).
- Keep the other features in a compact "Also in denotes" row.
- Every step, figure, row item and FAQ item is gated by the flags of the feature it describes; with job-ready features off the page degrades to an honest, shorter flow.
- Every claim matches code (limits, storage, threshold, what interviews require).
- Keep SSR and metadata, a11y, mono-safety and 44px tap targets from `home-guest-redesign`.

## Non-Goals
- No change to the signed-in home, `/login` (no register deep link), `app/layout.tsx` metadata or JSON-LD.
- No FAQPage JSON-LD in this change (follow-up, see design).
- No new feature flag, env var, server action, API route or Mongo data.
- No real user data or network calls on the guest page; all examples are static sample data.
- No Google sign-in promise (cannot be detected on the client, see design).

## Acceptance Criteria
- [ ] The guest page (also while `status === "loading"`) has exactly one h1, one `Main` nav (page-local, no global Navigation) and section h2s; with all job-ready flags on, the h1 reads "Get job ready, one interview at a time." with the second line in solid indigo (no gradient, no `bg-clip-text`, no `text-transparent`).
- [ ] The nav has logo (to `/`), in-page links "How it works", "What you'll see" and "FAQ" (each pointing at an existing section id, shown only when that section renders), "Sign in" and "Get started" (both `/login`). Below `md` the in-page links are hidden; Sign in and Get started stay.
- [ ] Hero shows a badge, subcopy, "Get started — it's free" (`/login`) and "See how it works" (anchor to the steps section, only when that section renders), and a `role="img"` example job-ready chart whose accessible name says it is an example and whose text states the sample values; it has no interactive children.
- [ ] "How it works" is an `<ol>` of 5 steps with all flags on, in this order: create account, upload CV, study and organise, practise interviews, improve and get the verdict; each item shows its number and an h3 title; a "Start with step 1" link goes to `/login`. On phones the steps stack vertically.
- [ ] Steps are gated and renumbered by order: no CV step unless `topics.enabled` and `jobReady.cvOnboarding`; no practise step unless `interview.enabled`; "every answer scored" wording only with `interview.progressTracking`; the verdict step and wording only with `interview.jobReadyVerdict` (and `interview.enabled`, `interview.progressTracking`); feedback-on-topics wording only with `jobReady.interviewFeedback` and its dependencies; with interviews off the list is account, study (and no verdict). The list is hidden, with its nav and hero links, if fewer than 2 steps remain.
- [ ] Step 1 says sign up free with email and does not mention Google.
- [ ] Hero headline, badge, subcopy and the hero figure follow the flags: job-ready variant (verdict on), interview variant (interviews on, verdict off), study variant (interviews off, today's "Your notes, organised and connected."); no variant mentions a CV, feedback, scores or a verdict whose flag is off.
- [ ] "What you'll see" shows only the example figures whose features are on (CV topics; interview feedback; verdict chart). Each is a labelled `role="img"` figure with an "Example" caption/label, aria text describing the sample, and no interactive children. The section is omitted when no figure applies. The verdict badge in the example uses an icon plus the text "Not job ready yet" and shows "Average 7.2, need 8.0" using `JOB_READY_THRESHOLD`.
- [ ] "Also in denotes" lists Tasks (`notes.tasks`), Share (`topics.sharing` and `social.sharedTopics`), Link (`topics.enabled`) and always Private; icons are `aria-hidden`.
- [ ] FAQ uses native `<details>`/`<summary>` items, each gated: "Do I need a CV?" (when interviews or CV onboarding are on), "How is job ready decided?" (verdict on), "What happens to my CV?" (CV onboarding or interviews on). The CV answer says notes, topics and tasks work without a CV and that mock interviews need one (PDF or DOCX, up to 5 MB). The verdict answer states the average of the last 5 completed interviews is 8 or more out of 10, with the numbers coming from `JOB_READY_THRESHOLD` and `JOB_READY_WINDOW`. The CV privacy answer says only extracted text is stored (never the file), that it is sent to an AI service to write topics and questions, that it can be replaced or deleted from Profile (only when `jobReady.cvOnboarding` is on), and that past interviews keep their own copy unless removal is chosen at delete time. The section is omitted when it has no items.
- [ ] CTA band ("Ready for your first mock interview?" in the job-ready variant, neutral copy otherwise) and footer keep links to `/login`; every link has `min-h-11`.
- [ ] Anchor scrolling is smooth only when the user has not requested reduced motion (CSS `prefers-reduced-motion: no-preference`), scoped to the guest page.
- [ ] Decorative icons have `aria-hidden="true"`; headings go h1, h2 (sections), h3 (steps, rows); no `text-slate-500`, `bg-gradient`, `bg-clip-text`, `text-transparent` in the guest page.
- [ ] With every flag group missing the page renders without throwing (hero, Private row, CTA, footer).
- [ ] Code made unused by the redesign is removed (`showInterviewHeroLine`, the interviews/topics cards in `getGuestFeatures`, the features grid section, old Preview if replaced) and `app/page.tsx` still renders `GuestHome` for non-authenticated users.
- [ ] The JSON-LD in `app/layout.tsx` no longer contains the unsubstantiated `aggregateRating` (or any review data); the rest of the JSON-LD is unchanged, still escapes `<`, and `noRawHtmlSinks` passes.
- [ ] The signed-in home and all other routes are unchanged; `tsc`, Jest and build pass.

## Background
- `GuestHome.tsx` renders nav, hero (Topics preview figure), a 6-card feature grid from `getGuestFeatures(flags)`, a CTA band and footer. Flags come from `useFeatureFlags()`; `app/layout.tsx` loads flags server-side so SSR output already follows flags. See `specs/changes/home-guest-redesign/`.
- Mockups (approved): `specs/changes/guest-home-guide/mockups/GuestGuide.dc.html` and `GuestGuidePhone.dc.html`.
- Behaviour found in code that drives copy:
  - Mock interviews require a CV: `app/api/interview/start/route.ts` returns 400 "Upload a resume file (PDF or DOCX)" when there is neither an uploaded file nor a saved CV. The mockup FAQ "No. You can ... practise interviews on any skills" is therefore wrong and is corrected here.
  - Limits: 5 MB (`CLIENT_MAX_CV_BYTES` in `lib/jobReady/config.ts`, `interviewConfig.maxResumeBytes`), PDF or DOCX; only extracted text (clamped to 20,000 chars) is stored, never the file (`job-ready-cv-onboarding`). Interviews keep their own copy of the text unless removal is ticked in the delete dialog.
  - Threshold: `JOB_READY_THRESHOLD = 8`, `JOB_READY_WINDOW = 5` in `lib/interview/jobReadyVerdict.ts`; scores are out of 10; completed interviews only.
  - Defaults: `interview.enabled` is off unless `NEXT_PUBLIC_FF_INTERVIEW === "true"`; other job-ready flags default on. A default deployment therefore shows the study variant plus the CV step.
  - Mockup step 5 says "Feedback lands on each topic": true only for CV topics, with `jobReady.interviewFeedback` and the user's Profile toggle on; copy says "your CV topics".
  - Email sign-up requires verifying the email before login (`app/actions.ts` registerUser, `app/login/page.tsx`); copy mentions confirming the email.
  - Google: `lib/auth.ts` always registers `GoogleProvider` (empty strings when env missing) and the login page always shows the Google button; `GOOGLE_CLIENT_ID` is not `NEXT_PUBLIC_*`, and the `auth.googleAuth` flag is not read by the login page. Whether Google works cannot be detected on the client, so "or Google" is dropped.
