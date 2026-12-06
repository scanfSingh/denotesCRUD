# Launch plan: 2–6 December 2026

Five daily releases. Each one goes through the `/feature` pipeline and is merged to `main` after reviewer sign-off.

**Owner's decisions (2 Dec 2026):**
- Fully automatic: specs, build, review, commit, PR and merge to `main` run without approval. Anything that needs the owner's own accounts waits for the owner.
- Delete the legacy pages `/inventory`, `/families`, `/crud` and `/app-demo`.
- A daily check-in continues the work at about 20:00 IST.

| Day | Date | Change name | Scope | Status |
|---|---|---|---|---|
| 1 | Wed 2 Dec | `launch-safety` | Daily per-user limits on AI features (interview, CV analysis, RAG chat, audio) · Gemini API key in a header, not the URL · admin-only or removed `/api/audio/test` · enable `NEXT_PUBLIC_FF_INTERVIEW` in production | done |
| 2 | Thu 3 Dec | `account-security` | Password sign-in requires a verified email · Google sign-in doesn't land on a squatted, unverified password account · Content-Security-Policy header · email via Resend, with Gmail SMTP as fallback | done |
| 3 | Fri 4 Dec | `reliability-cleanup` | Hosted OpenAI transcription in place of local whisper-node · delete the legacy pages and their actions · DB indexes (interviewAnswerScores, cvKey and other hot queries) · fix N+1 counts on the admin Users page. `/crud` (Tasks) was kept on purpose: the home page and navigation depend on it | done |
| 4 | Sat 5 Dec | `daily-practice` | Daily practice question with streaks · "you haven't practised" reminder emails sent by a Vercel cron job (opt-out, rate-limited) | done |
| 5 | Sun 6 Dec | `growth` | Job-description matching (gaps against CV and topics, plus a role-specific mock interview) · ~~shareable "Job ready" badge~~ (done early as `job-ready-report-card`) · analytics funnel (sign-up → CV → first interview) · final production check | done |

## Owner actions
- Day 1: approve adding `NEXT_PUBLIC_FF_INTERVIEW=true` on Vercel production.
- Day 2: create a Resend account, verify denotes.co.in in DNS, then add `RESEND_API_KEY` in Vercel.
- Day 3: confirm that OpenAI transcription is billed to `OPENAI_API_KEY`, and set a spending cap.
- Day 4: set `CRON_SECRET` in Vercel (a long random string); reminder emails also need `RESEND_API_KEY` from Day 2, until then the cron no-ops and reports `email-not-configured`.

## Notes
- Day 5 (`growth`): interview rounds/practice mode reverted 6 Dec after production glitches; to be re-landed after reproduction. Day 5 touched none of the interview internals.
- Day 5 owner actions: see `PRODUCTION_CHECKLIST.md` (env var names, flag defaults, and the live production smoke check after deploy).
