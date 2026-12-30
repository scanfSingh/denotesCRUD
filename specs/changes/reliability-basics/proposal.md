# Proposal: reliability-basics

## Problem Statement
When an AI service or the database stalls, users can watch a spinner with no answer and no error. The owner hears about an outage only if someone complains, and pull requests run no checks on the web app.

## Goals
- Every AI wait ends in an answer or an honest message.
- Input limits are clear, and AI cost is recorded more accurately.
- The owner gets an email when the site or its database is down.

## Non-Goals
- Changing the existing deadlines of interview questions, retries and final scoring.
- Alerts for AI-only outages, email delivery or the Java backend.
- Limits on running database queries, error monitoring, note size limits.
- A migration, paid service, dependency, required environment variable or feature flag.

## User Stories
- **Must** A. As a user, I never wait endlessly. (2, 3)
- **Must** B. As a user with a long answer, I know the limit and lose no text. (1a-1e)
- **Must** C. As a current user, everything switched on today keeps working. (1g, 1h)
- **Must** D. As the owner, I hear about an outage without watching the site. (4, 5c)
- **Should** E. As the owner, I see broken changes before they go live. (5a, 5b, 6)

## Acceptance Criteria
One commit per part, in this order. Lengths are characters after trimming.

### 1. Input and cost accuracy
- [ ] **1a** An interview answer or practice retry may have up to **10,000** characters. The server checks before saving, counting usage or calling the AI; a refusal changes nothing stored.
- [ ] **1b** The refusal reads "Your answer is too long: 10,250 characters. The limit is 10,000. Shorten it and send it again. Your text is still in the box." (real count). The box never cuts typed, pasted or spoken text, and shows "9,120 of 10,000 characters" from 9,000 up.
- [ ] **1c** Longer answers that are already saved still work in Continue, "Try again" for a missing next question (which sends the saved text again), finishing, scoring and reports.
- [ ] **1d** Spoken text contains each recognised phrase once. Today the recorder repeats earlier phrases, so ordinary spoken answers could reach the limit. A phrase really said twice is kept twice.
- [ ] **1e** `/api/audio/process` accepts up to **100,000** characters. Above that it answers 413 "This text is too long to process. The limit is 100,000 characters.", with no AI call or usage counted. The Audio Notes page still saves the full transcript, within the existing note size limit, and says "This recording is too long for AI notes, so we saved the full transcript as a basic note."
- [ ] **1f** Audio cost uses the larger of the reported length and a file-size estimate (bytes / 4,000, a normal speech bitrate of 32 kbps). Without a reported length it stays bytes / 2,000. Both stop at 300 seconds.
- [ ] **1g** `/api/interview/start` needs `interview.enabled` and `/api/rag/chat` needs `ragChat.enabled`, using the **effective** value (stored admin setting, else the default). A feature stored as on works even if its environment default is off. When off, a signed-in user gets 404 "Mock interviews are switched off right now." or "Notes chat is switched off right now.", with nothing saved, counted or sent to the AI. Interviews already open in a page can still be answered and finished.
- [ ] **1h** If stored flags cannot be read, the last value that server read is used. If there is none, the answer is 503 "We couldn't check this feature just now. Please try again in a moment." The environment default is not used: it could wrongly report a live feature as off.

### 2. Time limits
- [ ] **2a** All AI work in one request (search, main service, backup) ends **45 seconds** after it starts or 52 seconds after the request starts, whichever is first, including reading replies and automatic retries. With a backup configured, the main service gets at most 30 seconds (25 in notes chat). If it never replies, or stops mid-reply, the user gets the backup's answer. Transcription and audio processing have no backup and get the full 45 seconds.
- [ ] **2b** This covers the first interview question, daily practice, notes chat, CV topics, job match, learning plan, revision tips, audio transcription and processing. Every page or route making these calls declares the 60-second platform limit.
- [ ] **2c** Each vector search stops after 8 seconds and each index write or reset after 15, retries included. A timed-out call counts as failed, never as success, and the next call works normally. A stalled background re-index never affects saving a note.
- [ ] **2d** A CV topic step shares the 45 seconds across its topics. The first topic always starts; later ones start only with at least 15 seconds left, otherwise they stay pending. Finished topics are kept. One whose own AI call times out is marked failed, as today, so the process always ends.
- [ ] **2e** When every service fails or times out, the user sees the text below, never provider or setting names. "Your CV is saved." appears only after that save succeeded. Unexpected errors, database errors included, use the same message without that sentence. Limit, budget and CV file messages stay as they are.

| Where | Message |
|---|---|
| Interview start | "We couldn't start your interview just now. Your CV is saved. Please try again in a few minutes." |
| Notes chat | "The assistant couldn't answer just now. Please try again in a few minutes." |
| Learning plan | "We couldn't create your learning plan just now. Please try again in a few minutes." |
| Revision tip | "We couldn't create this tip just now. Please try again in a few minutes." |
| Others | Existing messages; audio processing still returns a basic note |

- [ ] **2f** The database gets 10 seconds to connect and 15 to find a server (30 each today). With no server reachable, a new connection attempt fails within 16 seconds; once one is back, the next request works without a redeploy.

### 3. Error page
- [ ] **3a** An unexpected page error shows "Something went wrong", "This page didn't load properly. Please try again. If it keeps happening, come back in a few minutes.", a "Try again" button and a "Go to home" link. It matches the app's look and works by keyboard and screen reader.
- [ ] **3b** "Try again" fetches the page again and shows it once the cause is gone. If the root layout itself fails, a version with the same text works without flags, session or database.
- [ ] **3c** It shows no error message, code or stack, and logs or sends nothing itself.

### 4. Health address
- [ ] **4a** `GET /api/health` needs no sign-in. It answers 200 `{"status":"ok"}` when the app can reach the database, else 503 `{"status":"not ok"}`, with no other detail and no caching outside the server.
- [ ] **4b** It answers within 8 seconds even if the database hangs. It makes one minimal database check and uses no session, flag, user data or AI.
- [ ] **4c** Each server instance checks at most once per 30 seconds. All other requests share that result, good or bad, whatever parameters they send.

### 5. GitHub workflows
- [ ] **5a** Every pull request and push to `main` runs a clean install, type check, all Jest tests and the production build. Any failure fails the run.
- [ ] **5b** Both workflows have read-only access, actions pinned by commit SHA, a time limit, no secrets and only dummy values.
- [ ] **5c** Every 15 minutes, off the hour (minutes 7, 22, 37, 52), and on demand, a workflow calls `https://denotes.co.in/api/health`, following HTTPS redirects. The final reply must be 200 with status "ok". It tries up to 3 times, 60 seconds apart, 15 seconds each. After 3 failures the run fails with "denotes.co.in is not healthy", so GitHub sends its failure email.

### 6. Reliable timing test
- [ ] **6a** The large-input test in `publicUser.test.ts` keeps its three inputs and three functions. It passes 20 runs in a row with one CPU-bound process per core, and fails when a quadratic version is swapped in temporarily.

## Success Measure
A simulated Gemini stall gets a Groq answer; a simulated outage fails the next scheduled check.

## Assumptions
- **10,000:** the answer box has no limit today. At about 1,200 characters a minute (fast speech, an estimate) this is over 8 minutes on one question.
- **100,000:** a 300-second upload gives about 6,000, but the page's browser recorder has no time limit. This allows over 80 minutes.
- 45 and 30 seconds are the existing interview values, leaving 15 of the platform's 60 for other work.
- The database's 10 and 15 seconds are cautious choices, not measurements.
- No feature flag: switching these fixes off would only bring back the waits.
- No other test asserts an upper limit on elapsed time.

## Decisions / Open Questions
1. 1d is included because the new limit would otherwise reject real spoken answers.
2. The check may start late, and each failed run sends its own email.
3. Audio estimate (1f): Delivery proposed bytes / 16,000 to avoid over-counting high-bitrate files. The lead chose 4,000: the estimate should be useful for ordinary speech, and over-counting costs little.

**Owner only, not blocking:**
- Run the health check once by hand after deployment. One early failure email is possible.
- Keep GitHub Actions failure emails on. For scheduled runs they go to whoever last changed the schedule.
- GitHub pauses schedules in public repositories after 60 days without activity; re-enable it then.
- Optionally require the checks before merging.
