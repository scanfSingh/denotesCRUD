# Design: job-ready-report-card

## Approach
A share-time snapshot. A new server action `shareReportCard(input)` authenticates, validates input, recomputes the verdict from `getCompletedSessionScores` (never trusting the client), refuses unless "ready", builds a privacy-safe snapshot with a pure builder (`lib/reportCard/snapshot.ts`) and upserts it by `userId` into `reportCards`. The slug is generated once on first share (slugified display-name prefix + 8-10 char random base32 suffix from `crypto.randomBytes`) and never changed on update; unique index plus retry-on-duplicate guarantees uniqueness. `stopSharingReportCard` sets `active:false`; re-share sets it true.

The public route `app/u/[slug]/page.tsx` is a Server Component that rate-limits per IP, loads the active card by slug (a store function that projects only public fields, so userId/email can never reach the render), and `notFound()`s otherwise (`not-found.tsx` shows "This report is no longer shared"). `generateMetadata` sets noindex and OG/Twitter large-image tags pointing to `/u/<slug>/opengraph-image`, implemented as a Node-runtime route using `ImageResponse` (the repo's existing OG file is edge, but Mongo needs Node). The home `JobReadyCard` gets a client `ShareReportCardButton` + `ShareReportCardDialog`, shown only when the verdict is "ready" and the flag is on.

### Decisions (made automatically, recorded here)
- **CV download dropped.** Only extracted text is stored (`userResumes.resumeText`, no file/blob), so no checkbox, button or `cvDownload` field are built.
- **Account deletion.** No delete-account path exists. Add `deleteReportCardForUser(userId)` and call it where a user document is removed in `lib/auth.ts` (unverified re-registration); document that any future delete-account feature must call it.
- **Role / difficulty / interviews count.** Role and difficulty come from the most recent session in `lastFive`; `interviewsCount` = number of completed sessions returned by `getCompletedSessionScores`; `questionsCount` = count of the user's `interviewAnswerScores` docs (count only, no text) via a new `countAnswerScoresForUser`.
- **Skill levels.** From `computeCvStats` per-CV-topic raw averages over covered topics; level Expert >= 9, Strong >= 8, Good >= 7, else omitted; sorted by score desc then title, max 6. If the CV feedback flags are off or there is no CV, `skills` is `[]` and the section is hidden.
- **Improving.** `lastFive` has 5 points and each score is strictly greater than the previous (oldest to newest).
- **Name formats.** `full` = name as in the user doc; `first-last-initial` = "Ada L."; `first` = "Ada". Fallback when no name: "Job-ready candidate". Name capped at 80 chars; initials avatar derived from the displayed name.
- **Open to work.** Stored as `openToWork: boolean` + `openToWorkNote` (trimmed, max 80, stored only if openToWork). Stripped of control characters. Rendered as text only (React escaping; no HTML).
- **LinkedIn URL.** Regex `^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%.]+\/?(\?.*)?$` after trim, max 200 chars; stored normalised (query/hash stripped). Rendered with `rel="noopener noreferrer nofollow"`, `target="_blank"`.
- **Rate limits.** Page: 60 requests / 60 s / IP; OG image: 120 / 60 s / IP (crawlers fetch images), keys `reportcard:page:<hashKey(ip)>` and `reportcard:og:<hashKey(ip)>`. Fails closed per `consumeAuthLimit`. OG returns 429 with `Retry-After`; page renders a "Too many requests" notice.
- **robots.txt.** Not changed: disallowing `/u/` would stop crawlers reading `noindex`; link-preview bots still need access.
- **Date display** uses fixed `en-GB` "d MMM yyyy" formatting in UTC to avoid hydration/server variance.
- **Image download** links to the OG image URL with the `download` attribute (same origin).
- **Mono theme.** The public page is a dark standalone page using plain Tailwind palette classes; in the signed-in dialog any colour that must survive the mono theme gets a small scoped `.mono` override in `styles/globals.css` (not `mono:` variants).

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `types/` (none) | n/a | Types live next to the code in `lib/reportCard/types.ts` |
| `lib/reportCard/types.ts` | add | `ReportCardDoc`, `PublicReportCard`, `ShareInput`, `SkillLevel`, `NameFormat` |
| `lib/reportCard/snapshot.ts` | add | Pure: `formatDisplayName`, `skillLevel`, `buildSkills`, `isImproving`, `buildSnapshot` |
| `lib/reportCard/slug.ts` | add | `slugify`, `generateSlug` (prefix + random suffix) |
| `lib/reportCard/validate.ts` | add | `validateShareInput` (name format, LinkedIn regex, location <= 80) |
| `lib/reportCard/store.ts` | add | `upsertReportCard`, `getActiveReportCardBySlug` (public projection), `getMyReportCard`, `deactivateReportCard`, `deleteReportCardForUser`, duplicate-slug retry |
| `lib/reportCard/rateLimit.ts` | add | `getRequestIp`, `limitReportCardPage`, `limitReportCardImage` wrapping `consumeAuthLimit`/`hashKey` |
| `lib/reportCard/urls.ts` | add | `profileUrl`, `ogImageUrl`, `linkedInShareUrl`, `linkedInAddToProfileUrl` |
| `lib/reportCard/enabled.ts` | add | `isReportCardEnabled()` (flag + interview/progress/verdict flags) |
| `lib/featureFlags.ts` | modify | add `jobReady.reportCard` |
| `lib/db/indexes.ts` | modify | add unique `reportCards.slug` and unique `reportCards.userId` |
| `lib/interview/answerScoreStore.ts` | modify | add `countAnswerScoresForUser(userId)` (count only) |
| `lib/auth.ts` | modify | call `deleteReportCardForUser` next to the user deletion at ~line 136 (best-effort, logged) |
| `app/report-card-actions.ts` | add | `getMyReportCardState`, `shareReportCard`, `stopSharingReportCard` |
| `app/u/[slug]/page.tsx` | add | Public server page, `generateMetadata`, rate limit, `notFound()` |
| `app/u/[slug]/opengraph-image.tsx` | add | Node runtime ImageResponse 1200x627, 404/429 handling |
| `app/u/[slug]/not-found.tsx` | add | "This report is no longer shared" |
| `app/u/[slug]/ReportCardView.tsx` | add | Presentational server component shared with the dialog preview |
| `app/components/home/ShareReportCardButton.tsx` | add | Client; button + dialog open state, returns focus |
| `app/components/home/ShareReportCardDialog.tsx` | add | Client dialog: form, preview, actions |
| `app/components/home/JobReadyCard.tsx` | modify | render the button when verdict status is "ready" and flag on (uses existing `verdict.trend`) |
| `styles/globals.css` | modify | only if needed: scoped `.mono` override for dialog accents |
| `FEATURE_FLAGS.md` | modify | document the flag |
| `SECURITY_NOTES.md` | modify | note public route, rate limit, privacy projection |
| `next.config.js` | none | CSP checked: no change needed (clipboard API and external navigations are not CSP-governed; `img-src` already allows `'self'`; `frame-ancestors 'none'` unaffected) |

## Data Model
New collection `reportCards` (one doc per user):
```
{
  _id: ObjectId,
  userId: ObjectId,            // unique index; never leaves the server
  slug: string,                // unique index; stable across re-shares
  active: boolean,
  displayName: string,
  nameFormat: "full" | "first-last-initial" | "first",
  role: string,
  difficulty: string,
  displayAverage: string,      // e.g. "8.6"
  scores: { score: number, completedAt: string }[],   // last 5, oldest->newest
  skills: { topic: string, level: "Expert" | "Strong" | "Good", score: number }[], // max 6
  interviewsCount: number,
  questionsCount: number,
  improving: boolean,
  openToWork: boolean,
  openToWorkNote?: string,     // <= 80 chars
  linkedinUrl?: string,
  verifiedAt: Date,            // time of the snapshot (shown as "Verified - <date>")
  createdAt: Date,
  updatedAt: Date
}
```
Indexes (added to `APP_INDEXES`): `{ slug: 1 }` unique, `{ userId: 1 }` unique. No email, answers, questions or CV text are stored. Public reads use a projection that excludes `_id` and `userId`.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| `getMyReportCardState()` (`app/report-card-actions.ts`) | Yes (`getCurrentUserId`) | none | `{ shared: boolean, slug?, url?, settings? }`; never userId |
| `shareReportCard(input)` | Yes | `{ nameFormat, openToWork, location, linkedinUrl }` | `{ success, slug, url, imageUrl }` or `{ success:false, error }`; errors: Unauthorized, Disabled, "Not job ready yet", validation messages |
| `stopSharingReportCard()` | Yes | none | `{ success }` |
| `GET /u/[slug]` (page) | No (public, rate limited per IP) | slug | HTML or `notFound()` |
| `GET /u/[slug]/opengraph-image` | No (public, rate limited per IP) | slug | PNG 1200x627, 404, or 429 |

All actions are flag-gated server-side, log via `logError` without PII, and `revalidatePath("/u/<slug>")` after mutations.

## UI
- Public page: Server Component, no `ProtectedRoute`, no client JS needed. Layout per the approved design (header with logo and URL, card, skills pills with legend, interview record with dated bars, "How this is scored", "Try denotes free" link to `/`). Level chips: Expert gold, Strong blue, Good grey. Bars have text labels (score and date) so meaning is not colour-only; `<h1>` is the name; landmark roles used.
- OG image: dark slate `#020617`, shield badge `#34D399`/`#052E1F` with a check on the left, then "VERIFIED JOB READY" (`#6EE7B7`), name (800 weight), "<Role> · <score>/10" (score `#38BDF8`), and a small logo line using `lib/brand/logo`.
- Home: `ShareReportCardButton` (client) in `JobReadyCard`, secondary button style (`min-h-11`). Dialog: `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, focus trap, Escape/backdrop close, focus returns to the trigger, labelled inputs, inline `role="alert"` errors, 44px targets, character counter for location. Before sharing: form + preview + "Create my report card" button; after: link actions (Share on LinkedIn, Copy link, Download image, Add to LinkedIn profile) and Stop sharing; "Save changes" updates an existing card.
- Client vs server: only the dialog/button are client components; the public page and OG are server.

## Feature Flag / Env
- New flag `jobReady.reportCard`, env `NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD !== "false"` (default on), documented in `FEATURE_FLAGS.md`. Effective only with `interview.enabled`, `interview.progressTracking`, `interview.jobReadyVerdict`. Server actions and the public routes check `featureFlags.jobReady.reportCard` (static env flag, like other job-ready actions).
- No new env vars. The profile base URL uses the existing site URL constant (`https://denotes.co.in`, per `app/layout.tsx` `metadataBase`) with a request-origin fallback in the actions; documented in the code.
