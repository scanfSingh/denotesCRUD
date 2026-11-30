# Quick Start Guide - Audio Transcription

## Step 1: Download Whisper Model

Before using audio transcription, download the Whisper model:

```bash
npm run download-whisper
```

Or manually:
```bash
npx whisper-node download base.en
```

**Note:** The first time you use transcription, whisper-node will attempt to auto-download the model if it's not found. However, it's recommended to download it manually first to avoid delays.

## Step 2: Start the Server

```bash
npm run dev
```

## Step 3: Test Audio Transcription

1. Navigate to `http://localhost:3000/audio-notes`
2. Click the microphone button
3. Record a short audio (5-10 seconds)
4. Click stop
5. Wait for processing (first time may take longer as model loads)
6. Your note should be created automatically!

## Troubleshooting

### Model Not Found Error
If you see "Whisper model not found":
```bash
npm run download-whisper
```

### FFmpeg Issues
Make sure `ffmpeg-static` is installed:
```bash
npm install ffmpeg-static
```

### Slow First Transcription
The first transcription is slower because:
- Model needs to be loaded into memory
- If auto-downloading, it needs to download the model first

Subsequent transcriptions will be faster.

## Model Options

You can download different models:

```bash
# Fast, less accurate (~75 MB)
npx whisper-node download tiny.en

# Balanced (recommended, ~142 MB)
npx whisper-node download base.en

# Slower, more accurate (~466 MB)
npx whisper-node download small.en
```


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

## Brand assets

The "denotes" mark geometry lives in `lib/brand/logo.ts` and is rendered by `app/components/Logo.tsx`. The static files (`app/icon.svg`, `app/apple-icon.svg`) are hand-authored from the same numbers. The raster outputs (`public/icons/*.png`, `public/apple-touch-icon.png`, `app/favicon.ico`, `public/favicon.ico`) and `public/icon.svg` are generated and committed. After changing the mark, regenerate them with:

```bash
npm run generate:brand
```

The output is deterministic, so a second run leaves `git status` clean.
