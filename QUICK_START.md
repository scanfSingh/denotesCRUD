# Quick Start Guide - Audio Transcription

Audio is transcribed by OpenAI's hosted API (`gpt-4o-mini-transcribe`, falling back to `whisper-1` only when the first model is unavailable). There is no model to download and no local binary to install.

## Step 1: Set the API key

Set `OPENAI_API_KEY` in `.env.local` (and in Vercel). Without it, `/api/audio/transcribe` returns 503. Confirm your OpenAI usage is billed to this key and set a spending cap.

## Step 2: Start the Server

```bash
npm run dev
```

## Step 3: Test Audio Transcription

1. Navigate to `http://localhost:3000/audio-notes`
2. Click the microphone button
3. Record a short audio (5-10 seconds)
4. Click stop
5. Your note should be created automatically!

## Limits

- Upload size: at most 4 MiB (Vercel's request body cap is 4.5 MB). Larger uploads get 413.
- Duration: at most 300 seconds (5 minutes), checked from the optional `durationSeconds` form field. The byte cap is the hard backstop.
- Daily quota: `AI_LIMIT_AUDIO_PER_DAY` (default 30 per user). Uploads rejected for size or duration do not use the quota.

## Troubleshooting

- 503 "Transcription is not configured": `OPENAI_API_KEY` is missing.
- 429: the daily audio limit was reached.
- 413: the recording is over 4 MiB or 5 minutes.
- Admins can check setup at `/api/audio/test` (booleans only).


## Auth secret

Session tokens are signed with a secret. Set one of these (`AUTH_SECRET` wins if both are set):

```bash
# generate a value
openssl rand -base64 32

AUTH_SECRET=<generated value>      # or NEXTAUTH_SECRET
```

- Local dev and tests: if unset, a development-only secret is used and a loud warning is logged once. Never deploy that way.
- Production: if the secret is missing, or is a known placeholder (for example `your-secret-key-change-in-production`, `changeme`), auth requests fail with a clear error. Secrets shorter than 32 characters log a one-time warning.
- Vercel: Project Settings > Environment Variables, add `AUTH_SECRET` for both **Production** and **Preview** (preview builds run with `NODE_ENV=production`). The build itself does not need it; the check runs on auth requests.

## Email (Resend)

Transactional email (verification, password reset, invites, notifications) goes through Resend when `RESEND_API_KEY` is set, otherwise through Gmail SMTP (EMAIL_SETUP.md).

1. Create an account at resend.com.
2. Add the domain `denotes.co.in` under Domains and create the DNS records Resend shows (SPF and DKIM, plus the optional DMARC record) at your DNS provider. Wait until the domain shows **Verified**.
3. Create an API key (sending access).
4. Set the env vars below locally in `.env.local` and in Vercel (Production and Preview), then redeploy.

```bash
RESEND_API_KEY=...                       # enables Resend
EMAIL_FROM_RESEND=noreply@denotes.co.in  # sender on the verified domain; falls back to EMAIL_FROM
EMAIL_FROM=your-gmail-address@gmail.com  # Gmail fallback sender; required when RESEND_API_KEY is unset
```

Gmail fallback: leave `RESEND_API_KEY` unset and keep `EMAIL_FROM` plus `EMAIL_PASSWORD` or `EMAIL_APP_PASSWORD` set. Password sign-in requires a verified email, so working email delivery is needed for new accounts.

## Admin access

Admins can open `/admin` (users, feature flags, RAG health). There are two ways to be an admin:

- **By email:** set `ADMIN_EMAIL` to one address or a comma-separated list (trimmed, case-insensitive; entries without `@` are ignored). There is **no default**: if it is unset or empty, nobody is an admin by email. The account must have a verified email (`emailVerified: true`; Google sign-in counts as verified).
- **By flag:** a user document with `isAdmin: true` is an admin, verified or not.

```bash
ADMIN_EMAIL=you@yourdomain.com     # or: one@yourdomain.com,two@yourdomain.com
```

Bootstrap a new deployment, either:

1. Set `ADMIN_EMAIL` to your own address in the deployment env, redeploy, then register (and verify) or sign in with Google using that address; or
2. Set the flag in Mongo: `db.users.updateOne({ email: "you@yourdomain.com" }, { $set: { isAdmin: true } })`.

After the first admin exists, grant further admins from the admin console; `ADMIN_EMAIL` can then be removed. If no admin can exist, a one-time warning is logged on the first admin check by a non-admin.

## Production checklist

- Set `NEXT_PUBLIC_FF_INTERVIEW=true` in the production environment. The mock interview is off by default, and because `NEXT_PUBLIC_` variables are inlined at build time you must **redeploy** after changing it. See FEATURE_FLAGS.md.
- Set `GEMINI_API_KEY` and/or `GROQ_API_KEY` and `OPENAI_API_KEY` (audio transcription and audio AI processing). The Gemini key is sent in the `x-goog-api-key` header, never in a URL.
- Set `ADMIN_EMAIL` so at least one admin exists (admins are exempt from the daily AI limits, but not from the monthly AI budget, and can open `/api/audio/test`).

## Optional: Java backend (topics)

Server-only env vars, off by default (names only; see FEATURE_FLAGS.md "Server-only backend switches" and the "Deploy on AWS" section of `backend/README.md` (deployed to AWS via GitHub Actions; see `infra/README.md`)): `JAVA_API_ENABLED` (master), `JAVA_API_TOPICS`, `JAVA_API_NOTES`, `JAVA_API_DAILY_PRACTICE`, `JAVA_API_SUBJECTS`, `JAVA_API_TASKS`, `JAVA_API_TOPIC_LINKS`, `JAVA_API_URL`, `JAVA_API_SECRET`, `JAVA_API_TIMEOUT_MS`. Without them the app uses MongoDB directly.

## Deleting topics

Deleting a topic also deletes all its subtopics (any depth) and the notes attached to any of them, and removes them from topic links and shares. This cannot be undone. With `JAVA_API_TOPICS` on, deploy the Java build with this behaviour; an older build deletes only the one topic.

Earlier deletes may have left orphaned data. To list it (read-only, ids only; uses `MONGODB_URI` from `.env.local`):

```bash
npm run topics:orphans                      # all users
npm run topics:orphans -- --user <userId>   # one user
```

Removing anything it lists is not automated and needs the owner's approval.

## Topics linked to themselves

Linking a topic to itself is rejected, but earlier versions allowed it when the id was given in a different letter case. To list any such topics (read-only, ids only; uses `MONGODB_URI` from `.env.local`):

```bash
npm run topics:self-links                      # all users
npm run topics:self-links -- --user <userId>   # one user
```

The script changes nothing. To remove a self-link, open the topic and use Unlink on the chip with its own title.

## Friend requests to yourself

Sending a friend request to yourself is rejected, but earlier versions allowed it when the id was given in a different letter case. To list any stored self requests and self friendships (read-only, ids only; uses `MONGODB_URI` from `.env.local`):

```bash
npm run friends:self                      # all users
npm run friends:self -- --user <userId>   # one user
```

The script changes nothing. `accepted` rows are self friendships (use Remove in the friends list), `pending` rows are open self requests (use Reject under received requests; they can't be accepted) and `rejected` rows have no effect.

## AI usage limits

Paid-AI features are limited per user per UTC day. Defaults can be overridden with server-side env vars (optional):

| Env var | Default |
|---------|---------|
| `AI_LIMIT_INTERVIEW_PER_DAY` | `60` |
| `AI_LIMIT_CV_PER_DAY` | `20` |
| `AI_LIMIT_RAG_PER_DAY` | `50` |
| `AI_LIMIT_AUDIO_PER_DAY` | `30` |

Past the limit users get "You've reached today's limit for ... It resets at 00:00 UTC." (HTTP 429). Admins are not limited by the daily limits. Details in FEATURE_FLAGS.md.

## AI spend caps

Every successful paid AI call (OpenAI, Gemini, Groq) adds its estimated cost to a per-provider, per-UTC-month meter in MongoDB (`ai_spend`). Before a paid call the app checks the provider's monthly cap. Set the defaults with server-side env vars (optional):

| Env var | Default (USD/month) |
|---------|---------------------|
| `AI_BUDGET_OPENAI_USD` | `5` |
| `AI_BUDGET_GEMINI_USD` | `20` |
| `AI_BUDGET_GROQ_USD` | `5` |

- A value is a number from 0 to 10000, or `off` (same as `0`, which switches that provider off). An invalid value falls back to the default. There is no "unlimited": use `10000` for a very high cap.
- An admin can override each cap at `/admin/ai-spend` (no redeploy; takes effect within about 60 s on every instance, immediately on the one that saved). "Reset to default" removes the override.
- Gemini over its cap falls back to Groq, like a quota error. When every provider a feature needs is over its cap, users get HTTP 503 with code `AI_BUDGET_REACHED` and "AI features are paused for the rest of the month. Please try again after 1 <next month>." A request blocked this way does not use up the user's daily quota.
- Admins are not exempt from the monthly budget (they are metered and blocked like everyone else).
- Figures are estimates (token usage or audio length times published prices; see FEATURE_FLAGS.md). It is a soft cap: calls already in flight can overshoot it slightly. The provider dashboards are authoritative: platform.openai.com/settings/organization/limits, aistudio.google.com, console.groq.com.

## Account deletion

Users can delete their own account in Profile when the flag `account.selfDeletion` is on (default off, see FEATURE_FLAGS.md). It cannot be undone.

Test it with a **test account only**, never your own:

1. Sign in as an admin and turn on "Account deletion" at `/admin/flags`. It can take 30 seconds to show.
2. Create a test account and a second account, and make them friends.
3. In the test account add a topic, a note, a task assigned to the friend and a CV. Share the topic with the friend. If the account is job ready, also share the public report card and copy its link.
4. From the friend, assign a task to the test account.
5. Open the test account in a second browser as well.
6. In the first browser open Profile, choose "Delete my account" and download the data.
7. Type DELETE, enter the password (or the emailed code for a Google account) and confirm.
8. The page says that the account was deleted. If it says that the account is closed, a part is still unfinished: see below.
9. Reload the second browser (the second device): it must ask you to sign in.
10. If you shared a report card, open the report card link: it must no longer work.
11. As the friend, open Friends, Topics and Tasks: the test account, its topic and its task are gone, and the friend's own task is there, unassigned.
12. Sign up again with the same address: the new account must be empty.

- `CRON_SECRET` is needed for automatic retry and for the late sweep. The daily job of the practice reminders finishes stopped deletions, retries the search index and, at least 15 minutes after a deletion, removes anything written late. It does so whatever the flags say. Without `CRON_SECRET` a stopped deletion goes on only when someone signs in or signs up with that address.
- An account without a password gets its code by email, so email must be set up (see "Email (Resend)").
- The last admin cannot delete their account. Make someone else an admin first.
- Before you remove `UPSTASH_VECTOR_REST_URL` or `UPSTASH_VECTOR_REST_TOKEN`, clear the index in the Upstash console. The app cannot reach it afterwards.
- Not removed at once: backups and logs of the providers, and emails already sent.
- You can turn the flag off at any time. That stops new requests; a deletion that has started still finishes.

## Privacy page

`/privacy` is off until you publish it.

1. Sign in as an admin and open `/admin/privacy` ("Privacy page" in the sidebar).
2. Fill in "Who runs denotes", "Contact email" (shown publicly) and "How long CVs are kept" (your own words), then Save. denotes does not delete CVs automatically, and the page says so.
3. Turn on "Privacy page" at `/admin/flags`.
4. Open `/privacy` signed out and read it. It describes what the code does; check that it matches your deployment and meets your own legal obligations, which denotes does not assess.

It can take 30 seconds for a change to show everywhere. To take the page down, turn the flag off or clear one of the three fields and save.

## Brand assets

The "denotes" mark geometry lives in `lib/brand/logo.ts` and is rendered by `app/components/Logo.tsx`. The static files (`app/icon.svg`, `app/apple-icon.svg`) are hand-authored from the same numbers. The raster outputs (`public/icons/*.png`, `public/apple-touch-icon.png`, `app/favicon.ico`, `public/favicon.ico`) and `public/icon.svg` are generated and committed. After changing the mark, regenerate them with:

```bash
npm run generate:brand
```

The output is deterministic, so a second run leaves `git status` clean.
