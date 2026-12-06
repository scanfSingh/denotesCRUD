# Tasks: growth

## Implementation Checklist
- [x] Add flags `jobMatch.enabled`, `analytics.enabled`, `navigation.jobMatch` to `lib/featureFlags.ts` and meta/labels in `lib/admin/flagMeta.ts`
- [x] Create `lib/jobMatch/types.ts`
- [x] Create `lib/jobMatch/gates.ts` (`isJobMatchEnabled`)
- [x] Create `lib/jobMatch/validate.ts` (`validateJd`, 200..8000)
- [x] Create `lib/jobMatch/extract.ts` (prompt + defensive `parseExtraction`)
- [x] Create `lib/jobMatch/compute.ts` (matched, gaps, weak)
- [x] Create `lib/jobMatch/store.ts` (`jobMatches` summary only)
- [x] Create `lib/interview/setupPrefill.ts` (`parseSetupPrefill`, `buildInterviewHref`)
- [x] Create `lib/analytics/events.ts` (`trackEvent`, never throws, flag-gated, deduped)
- [x] Create `lib/analytics/funnel.ts` (`buildFunnel`, `loadFunnel` incl. derived interview steps)
- [x] Add indexes for `analyticsEvents` in `lib/db/indexes.ts`
- [x] Create `app/job-match-actions.ts` (`analyzeJobDescription`, `getLatestJobMatch`, `addJobMatchGapsAsTopics`)
- [x] Instrument `signup` in `registerUser` (`app/actions.ts`) and the Google insert in `lib/auth.ts`
- [x] Instrument `cv_uploaded` in `app/api/job-ready/cv/route.ts`
- [x] Instrument `report_card_shared` in `app/report-card-actions.ts`
- [x] Instrument `daily_practice_answered` in `app/daily-practice-actions.ts`
- [x] Create `app/job-match/layout.tsx` and `page.tsx`
- [x] Create `app/job-match/JobMatchClient.tsx`
- [x] Add the setup-form prefill effect to `app/mock-interview/page.tsx` (setup phase only)
- [x] Add "Job Match" link to `app/components/Navigation.tsx`
- [x] Create `app/components/home/JobMatchCard.tsx` and render it in `SignedInHome.tsx`
- [x] Create `app/admin/components/FunnelSection.tsx`, loader in `app/admin/data.ts`, render in `app/admin/page.tsx`
- [x] Document flags in `FEATURE_FLAGS.md`
- [x] Create `PRODUCTION_CHECKLIST.md` (env var names only, flags and defaults, owner actions)
- [x] Update `specs/LAUNCH_PLAN.md`: Day 5 done; note the reverted interview change under owner actions/notes
- [x] Write the tests listed in `test.md`

## Notes
- Order: types -> lib -> actions/instrumentation -> components -> pages -> docs.
- Do not edit `lib/interview/generator.ts`, `app/interview-actions.ts`, `app/api/interview/start/route.ts`, `lib/interview/store.ts`, or the interview phase of `app/mock-interview/page.tsx`. The reviewer should diff `page.tsx` to confirm only the prefill effect and import were added.
- All `trackEvent` calls are `void trackEvent(...)` placed after the main write succeeded, so behaviour of callers is unchanged.
- Never log or persist the raw JD. Never log the LLM response.
- Admin files: no `rounded-full`, `<nav>`, gradients, `text-slate-500/600`, `console.*`, or logger calls (static scan in `app/admin/__tests__/monoSafe.test.ts`).
- `PRODUCTION_CHECKLIST.md` must contain names only. Include: `MONGODB_URI`, `NEXTAUTH_SECRET`/`AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAIL`, `RESEND_API_KEY`, `EMAIL_FROM_RESEND`, `CRON_SECRET`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `UPSTASH_VECTOR_REST_URL`, `UPSTASH_VECTOR_REST_TOKEN`, `RAG_INGEST_SECRET`, `AI_BUDGET_*_USD`, `AI_LIMIT_*_PER_DAY`, and `NEXT_PUBLIC_FF_*` (note `NEXT_PUBLIC_FF_INTERVIEW=true` required).
