# Design: guest-home-guide

## Approach
Keep `app/page.tsx` as is (guest = `status !== "authenticated"`, includes loading). Rework `GuestHome.tsx` into the guided layout and move all copy and gating into pure, unit-testable functions in `app/components/home/guestFeatures.ts`: `getGuestHero(flags)`, `getGuestSteps(flags)`, `getGuestExamples(flags)`, `getGuestFaq(flags)` and a reduced `getGuestFeatures(flags)` (the "Also in denotes" row). `GuestHome` composes sections from these and renders a section (and its nav/hero anchor) only when its data is non-empty. Components stay presentational and static; example figures use hard-coded sample data, no network, no user data.

Flag model (one `Gates` helper inside `guestFeatures.ts`, all optional-chained so missing groups mean off):
- `cv` = `topics.enabled && jobReady.cvOnboarding`
- `interviews` = `interview.enabled`
- `scores` = `interviews && interview.progressTracking`
- `verdict` = `scores && interview.jobReadyVerdict`
- `feedback` = `scores && cv && jobReady.interviewFeedback` (needs interview.enabled, progressTracking, cvOnboarding, topics.enabled, as documented in `lib/featureFlags.ts`)
- `study` = `topics.enabled`; `tasks` = `notes.tasks`; `sharing` = `topics.sharing && social.sharedTopics`; `friends` = `social.friends`.

Hero variants:
| Variant | When | h1 (line 1 / accent line) | Subcopy (each clause only if its gate holds) | Figure |
| --- | --- | --- | --- | --- |
| `job-ready` | `verdict` | "Get job ready," / "one interview at a time." | [cv: "Upload your CV and denotes turns it into study topics."] "Practise mock interviews" [feedback: ", read the feedback on each topic"] ", and know exactly when you're ready." | Example job-ready chart |
| `interview` | `interviews && !verdict` | "Prepare for interviews," / "one answer at a time." | [cv: CV topics sentence] "Practise mock interviews" [scores: " and see a score for every answer"] "." | none (or Topics preview if `study`) |
| `study` | otherwise | "Your notes," / "organised and connected." | "Write topics, link related ideas, track tasks and share with friends." clauses gated as today by `topics`, `tasks`, `sharing` | Topics preview if `study` (existing `Preview` component, kept) |
Badge: interviews on "Notes + interview practice, in one place"; off "Notes and tasks, in one place" (tasks) or "Your study notes, in one place". Never "AI assistant" wording. The accessible h1 text is one sentence ("Get job ready, one interview at a time.") with the accent line in a block span with `text-indigo-300`.

Steps (`getGuestSteps(flags): GuestStep[]`, `{ id, title, description }`, numbering by array index, rendered in `<ol>`):
1. `account` (always): "Create your account" / "Sign up free with email. You'll confirm your email address with a link, then sign in." No "Google" (see below).
2. `cv` (if `cv`): "Upload your CV" / "Upload a PDF or DOCX up to 5 MB. We read your skills, tools and projects and create a "From my CV" set of study topics with short notes." The 5 MB comes from importing `CLIENT_MAX_CV_BYTES` (`lib/jobReady/config.ts`), formatted `${bytes/1024/1024} MB`, so copy cannot drift.
3. `study` (if `study || tasks`): "Study and organise" / sentence assembled from available clauses: "Edit topics" + ", link related ideas" (study) + ", keep tasks next to your notes" (tasks) + " and share with friends" (sharing). Tasks-only: "Keep your tasks next to your notes." Fallback title when study off: "Organise your tasks".
4. `practise` (if `interviews`): "Practise interviews" / "Mock interviews ask about your experience from your CV." [scores: " Every answer gets a score out of 10."] The CV mention is true regardless of `cvOnboarding` because the interview start route requires a CV. When `cv` is off, add " You upload your CV when you start an interview." to be accurate.
5. `verdict` (if `verdict`): "Improve and get the verdict" / [feedback: "Feedback is saved on your CV topics. "] "Average {THRESHOLD} or more across your last {WINDOW} interviews and you're job ready." Constants imported from `lib/interview/jobReadyVerdict` (pure module, imports only a type). Else, if `scores`: `progress` "Review your progress" / "See your scores and which topics to revise next." (Progress tab, `progressTracking`). Else no step 5.
Fallback examples: interviews off gives steps 1, 3 (renumbered 1-2); CV on and interviews off gives 1, 2, 3; interviews on without verdict and without cv gives 1, 3, 4, [progress]. If fewer than 2 steps result (only "account"), `getGuestSteps` returns `[]`; GuestHome then drops the section, the "How it works" nav link and the hero "See how it works" link.

Examples (`getGuestExamples(flags)` returns ids in order): `cv-topics` (if `cv`), `feedback` (if `feedback`), `verdict` (if `verdict`). Captions: "Topics built from your CV", "Feedback saved on your CV topics", "A clear job-ready verdict". Each figure has an visible "Example" tag and `aria-label` such as "Example: topics created from a CV" and role="img" with children presentational. The verdict example: three-to-five sample bars with an 8 line, text "Not job ready yet" with an X/dash icon (`aria-hidden`), "Average 7.2, need 8.0 (0.8 to go)" derived from sample scores and `JOB_READY_THRESHOLD`; badge uses icon + text, solid colours. The hero chart shows the "Job ready" variant with a check icon + text, sample average 8.0 (unrounded sample average must be >= 8, e.g. scores 7, 8, 8.5, 8, 8.5 -> 8.0). Sample data are constants in `GuestHome.tsx` (or a small `guestExamples.ts`).

FAQ (`getGuestFaq(flags): {id, question, answer}[]`):
- `cv-needed` (if `interviews || cv`): Q "Do I need a CV to use denotes?" A: notes, topics and tasks work without a CV; [interviews: "Mock interviews use your CV (PDF or DOCX, up to 5 MB) to ask questions about your experience, so you upload one when you start your first interview."] [cv: "Uploading it on your dashboard also gives you a head start with study topics."]. This corrects the mockup, which said interviews work on any skills without a CV.
- `job-ready` (if `verdict`): "How is "job ready" decided?" A: "When the average score of your last {WINDOW} completed mock interviews is {THRESHOLD} or more out of 10."
- `cv-privacy` (if `cv || interviews`): "What happens to my CV?" A: "We store only the text extracted from your CV, never the file." + " The text is sent to an AI service to write your topics and interview questions." + [cv: " You can replace or delete it any time from your profile."] + [interviews: " Past mock interviews keep their own copy of the text unless you choose to remove it when you delete your CV."] Interviews-without-CV-onboarding does not claim delete (Profile CV section is gated by `jobReady.cvOnboarding`).
Rendered as `<details><summary>` (native; summary `min-h-11`, focus ring, decorative chevron `aria-hidden`, no JS state). Section hidden when empty.

"Also in denotes" (`getGuestFeatures` reduced): ids `tasks`, `share`, `linked`, `private`; copy trimmed to one short phrase each ("Tasks next to your notes", "Share topics with friends", "Link related topics", "Private by default"). `topics` and `interviews` ids are removed (covered by steps). Rendered as a compact `<ul>` of chips with `aria-hidden` icons under an h2 "Also in denotes". `private` is always present so the row is never empty.

Navigation: page-local `<nav aria-label="Main">`; in-page links in a `hidden md:flex` group (`<a href="#how-it-works">`, `#examples`, `#faq`; plain anchors, not `next/link`, so hash scroll is native); Sign in/Get started always visible. Section ids: `how-it-works`, `examples`, `faq`; each section `aria-labelledby` its h2. Not sticky, so no scroll-margin needed. Smooth scrolling: in `styles/globals.css` add `@media (prefers-reduced-motion: no-preference) { html:has([data-guest-home]) { scroll-behavior: smooth; } }`, with `data-guest-home` on the GuestHome wrapper, so other pages are unaffected and reduced-motion users get instant jumps.

Google copy: `lib/auth.ts` always registers Google with `process.env.GOOGLE_CLIENT_ID || ""`; the login page renders the Google button unconditionally; `GOOGLE_CLIENT_ID` is not `NEXT_PUBLIC_*` so the client cannot tell if it works; `auth.googleAuth` is an env flag not consulted by the login page. Decision: step 1 says "Sign up free with email" only. Follow-up (not here): expose a safe `googleConfigured` boolean from the server and gate both login button and copy.

SEO / JSON-LD: metadata in `app/layout.tsx` and SSR are untouched (GuestHome is a client component but SSRs; `<details>` content is in the HTML). FAQPage JSON-LD is not added: it would need a second `dangerouslySetInnerHTML` sink, but `lib/security/__tests__/noRawHtmlSinks.test.ts` allows only the exact layout line and `sanitize-user-html-xss` forbids others; the layout's JSON-LD is a static module constant while FAQ content is flag-dependent. Recorded as follow-up: render FAQPage from the layout via the same sink with the same constant-plus-escape pattern, fed by `getGuestFaq` on the server. Side note for a follow-up (not changed here): the layout `jsonLd` already claims an `aggregateRating`; worth a separate review.

Mono-safety and contrast: solid colours only. Headings `text-slate-50`, body `text-slate-300`, secondary `text-slate-400`, no `text-slate-500`. Primary CTAs `bg-indigo-600 hover:bg-indigo-500 text-white`; nav/CTA band "Get started" `bg-slate-50 text-slate-900`. Step number badges solid `bg-indigo-950 text-indigo-200 border-indigo-800` with the number as text. Verdict example: "Job ready" `bg-emerald-950 text-emerald-200` + check icon; "Not job ready yet" `bg-amber-950 text-amber-200` + cross/minus icon; both always with text. Focus ring class `FOCUS` reused on every link and summary.

Responsive (phone mockup): hero stacks (text, then figure), h1 `text-4xl sm:text-5xl lg:text-6xl`; steps `<ol>` is `flex flex-col` with a vertical connector on phones and `lg:grid lg:grid-cols-5` (horizontal stepper) on desktop; examples grid `grid-cols-1 md:grid-cols-3`; also-row wraps; FAQ full width; CTA band and footer as today; in-page nav links `hidden md:flex`; all links and summaries `min-h-11`.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `app/components/home/guestFeatures.ts` | modify | Add `getGuestHero`, `getGuestSteps`, `getGuestExamples`, `getGuestFaq`; slim `getGuestFeatures` to tasks/share/linked/private; delete `showInterviewHeroLine` and the `topics`/`interviews` ids from `GuestFeatureId`. Imports `JOB_READY_THRESHOLD`, `JOB_READY_WINDOW` from `@/lib/interview/jobReadyVerdict` and `CLIENT_MAX_CV_BYTES` from `@/lib/jobReady/config` (verify neither pulls server-only code into the client bundle; both are plain constants). |
| `app/components/home/GuestHome.tsx` | modify | New sections (hero, how it works, examples, also row, FAQ, CTA band, footer); delete the features grid section and ICONS entries for removed ids; keep `Preview` only for the study variant. May split sub-components into `app/components/home/guest/*.tsx` if the file passes ~400 lines. |
| `styles/globals.css` | modify | Scoped smooth-scroll rule inside `prefers-reduced-motion: no-preference`. |
| `app/__tests__/home-page.test.tsx` | modify | Guest describe block only (selectors below). |
| `app/components/home/__tests__/GuestHome.test.tsx` | modify | Rewrite for new sections. |
| `app/components/home/__tests__/guestFeatures.test.ts` | modify | Cover new functions; update the old ones. |
| `specs/changes/guest-home-guide/mockups/GuestGuide.dc.html`, `GuestGuidePhone.dc.html` | create | Copied approved mockups (done). |

Verified existing: `app/page.tsx`, `app/components/home/GuestHome.tsx`, `app/components/home/guestFeatures.ts`, `app/components/FeatureFlagsProvider.tsx`, `app/layout.tsx`, `styles/globals.css`, `lib/featureFlags.ts`, `lib/interview/jobReadyVerdict.ts`, `lib/jobReady/config.ts`, `lib/auth.ts`, `app/api/interview/start/route.ts`, `lib/security/__tests__/noRawHtmlSinks.test.ts`, `specs/changes/home-guest-redesign/`, `job-ready-*` specs.

## Test selectors that change
`app/__tests__/home-page.test.tsx` (guest block): h1 accessible name "Your notes, organised and connected." becomes variant dependent (default test flags need the variant stated); `getByText(/write topics, link related ideas/i)` (only study variant); heading "Everything for learning in one place" and "Tasks" h3 removed (Tasks becomes an "Also in denotes" item, not an h3 heading... use list item text); heading "Ready to bring your notes together" becomes "Ready for your first mock interview?" (job-ready variant); `li svg` count of 6 becomes the also-row count plus step icons; "4 get-started links" count changes (nav, hero, step CTA, CTA band, footer = 5 with all sections; assert per section instead of a total); loading test `toHaveTextContent("Your notes,")` becomes the variant's first line; "no assistant text" assertions stay.
`GuestHome.test.tsx`: region "Everything for learning in one place" and the six h3 card titles; "see exactly what to revise next" test (`showInterviewHeroLine`); region "Your notes, organised and connected." and `getByRole("list")` grid class assertions (now multiple lists); region "Ready to bring your notes together?" and "Create a free account in under a minute." copy; "Preview of the Topics page" figure (study variant only); tolerance test expects 1 h3 (now 0 h3 steps and the Private item).
`guestFeatures.test.ts`: "six cards in order", Mock interviews and Topics/Linked hide tests, interview-description copy tests, `showInterviewHeroLine` suite.

## Data Model
None.

## Server Actions / API
None added or called.
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| (none) | n/a | n/a | n/a |

## UI
Client component `GuestHome` (needs `useFeatureFlags`); no `useEffect`, no state, no data fetching. Landmarks: `<header><nav aria-label="Main">`, `<main>` with sections (hero `aria-labelledby="hero-h"` containing the only h1; `how-it-works`; `examples`; also row; `faq`; CTA band), `<footer><nav aria-label="Footer">`. Steps: `<ol>` with `<li>` per step (number as visible text in a badge, h3 title, description); decorative connectors `aria-hidden`. Figures: `<figure role="img" aria-label="Example: ...">` plus visible `<figcaption>` outside the img role (so it stays readable) containing "Example" and the caption; no links/buttons inside. FAQ: `<details>`/`<summary>`. All icons `aria-hidden="true" focusable="false"`.

## Feature Flag / Env
No new flag and no env vars. Decision: this is a redesign of an existing page, and every block is gated by the flag of the feature it describes (same decision as `home-guest-redesign`); a "guided guest home" flag would keep the old page reachable for no benefit. Roll back by revert. Flags read (all via `useFeatureFlags()`, optional-chained): `topics.enabled`, `topics.sharing`, `social.sharedTopics`, `social.friends`, `notes.tasks`, `notes.richTextEditor` (no longer needed; remove), `interview.enabled`, `interview.progressTracking`, `interview.jobReadyVerdict`, `jobReady.cvOnboarding`, `jobReady.interviewFeedback`. `FEATURE_FLAGS.md` needs no change (no new flag); optionally add a one-line note that the guest home reads these flags if the doc has a "where flags are used" section (check, skip if none).
