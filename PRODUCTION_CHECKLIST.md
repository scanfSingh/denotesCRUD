# Production checklist

Names only. Never put values in this file. Secrets live in Vercel project settings and `.env.local` (git-ignored).

## Required environment variables
| Name | Needed for |
|------|------------|
| `MONGODB_URI` | Database (required) |
| `NEXTAUTH_SECRET` or `AUTH_SECRET` | Auth; production refuses to run auth without one |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `ADMIN_EMAIL` | Admin access (one address or a comma list; the account must be email-verified) |
| `RESEND_API_KEY`, `EMAIL_FROM_RESEND` | Email (verification, reset, invites, reminders) |
| `CRON_SECRET` | Daily practice reminder cron (returns 401 without it); the same cron finishes account deletions |
| `OPENAI_API_KEY` | Audio transcription and audio AI processing |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | Interview, CV, Job Match, daily practice (at least one) |
| `UPSTASH_VECTOR_REST_URL`, `UPSTASH_VECTOR_REST_TOKEN` | RAG chat |
| `RAG_INGEST_SECRET` | RAG ingest endpoint |

## Optional environment variables
- `AI_BUDGET_*_USD` (`AI_BUDGET_OPENAI_USD`, `AI_BUDGET_GEMINI_USD`, `AI_BUDGET_GROQ_USD`): monthly spend caps.
- `AI_LIMIT_*_PER_DAY` (`AI_LIMIT_INTERVIEW_PER_DAY`, `AI_LIMIT_CV_PER_DAY`, `AI_LIMIT_RAG_PER_DAY`, `AI_LIMIT_AUDIO_PER_DAY`): daily per-user limits. Job Match uses the CV limit.
- `NEXT_PUBLIC_FF_*`: feature flags, inlined at build time (redeploy after changing). See FEATURE_FLAGS.md.

## Feature flags and production defaults
| Flag | Production default | Notes |
|------|--------------------|-------|
| `NEXT_PUBLIC_FF_INTERVIEW` | `true` (must be set) | Off unless set to `true` |
| `NEXT_PUBLIC_FF_RAG_CHAT` | off | Needs Upstash and an LLM key |
| `NEXT_PUBLIC_FF_AI_PROCESSING` | off | Needs `OPENAI_API_KEY` |
| `NEXT_PUBLIC_FF_JOB_MATCH` | on | Needs `GEMINI_API_KEY` or `GROQ_API_KEY` |
| `NEXT_PUBLIC_FF_NAV_JOB_MATCH` | on | Nav link |
| `NEXT_PUBLIC_FF_ANNOUNCEMENTS`, `NEXT_PUBLIC_FF_ANNOUNCEMENTS_EMAIL`, `NEXT_PUBLIC_FF_NAV_ANNOUNCEMENTS` | on | Email needs `CRON_SECRET` and `RESEND_API_KEY`; optional `ANNOUNCEMENT_EMAIL_CAP`; second cron `/api/cron/announcement-emails` in `vercel.json` |
| `NEXT_PUBLIC_FF_ANALYTICS` | on | Growth funnel events and admin section |
| `NEXT_PUBLIC_FF_DAILY_PRACTICE`, `NEXT_PUBLIC_FF_DAILY_PRACTICE_REMINDERS` | on | Reminders need `CRON_SECRET` and `RESEND_API_KEY` |
| `NEXT_PUBLIC_FF_ACCOUNT_DELETION` | off | Account deletion in Profile. Run the test in QUICK_START.md "Account deletion" before turning it on; needs `CRON_SECRET` for automatic retry |
| `NEXT_PUBLIC_FF_PRIVACY_PAGE` | off | `/privacy`. Also needs the three details at `/admin/privacy`; see QUICK_START.md "Privacy page" |
| `NEXT_PUBLIC_FF_JOB_READY_*`, `NEXT_PUBLIC_FF_INTERVIEW_*` | on | Other defaults are on; see FEATURE_FLAGS.md |

## Owner actions pending
- Set `NEXT_PUBLIC_FF_INTERVIEW=true` on Vercel production.
- Create a Resend account, verify the sending domain in DNS, then set `RESEND_API_KEY` and `EMAIL_FROM_RESEND`.
- Set a spending cap with OpenAI for `OPENAI_API_KEY`.
- Set `CRON_SECRET` to a long random string.
- Test account deletion with a test account (QUICK_START.md "Account deletion"), then decide when to turn on `account.selfDeletion` at `/admin/flags`.
- Publish the privacy page: decide who runs denotes, the public contact address and how long CVs are kept, enter them at `/admin/privacy`, then turn on `privacy.page` (QUICK_START.md "Privacy page").
- Set `ADMIN_EMAIL` and make sure that account's email is verified.
- After deploy: verify the app connects to Atlas (sign in and open the home page). MongoDB TLS certificate and hostname checks are now on; if the connection fails, revert the commit that removed the relaxed TLS options.
- After deploy: open `/api/health`. It needs no sign-in and answers 200 `{"status":"ok"}` when the app can reach the database, else 503 `{"status":"not ok"}`. Each server instance checks at most once per 30 seconds, so a change can take that long to show. The Uptime workflow in GitHub Actions calls it every 15 minutes: run it once by hand after the first deploy, keep GitHub Actions failure emails on, and re-enable the schedule if GitHub pauses it after 60 days without repository activity.
- After deploy: run the live production smoke check (sign in, open `/job-match`, check the admin Growth funnel).
- Interview rounds and practice mode are re-landed with the flag `interview.roundsPractice` default OFF. Before deploy, open /admin/flags and confirm it is off: the flags document in MongoDB is seeded with every flag value on first read, so a `roundsPractice: true` stored while the feature was live stays on regardless of the env default (reset it from /admin/flags). After deploy, verify it is still off, then enable it from /admin/flags and smoke-test Practice mode (feedback, retry, Back to feedback, mic switch to Type).
