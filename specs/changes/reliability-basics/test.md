# Test Plan: reliability-basics

No test calls a real service. "Stall" means a promise that never settles, with fake timers. New files are marked *.

| # | Case | Test file |
|---|---|---|
| 1a | 10,000 passes, 10,001 is refused; spaces around it do not count; no save, usage or AI call; same for retry | `app/__tests__/interview-actions.limit.test.ts`* |
| 1b | Exact text; counter at 8,999, 9,000 and 10,001; pasted and spoken text stays whole; nothing sent; focus in the box | `messages.test.ts`, `liveNotice.test.ts`, `page.answer-limit.test.tsx`* |
| 1c | A saved 12,000-character answer gets its next question and can finish; different long text is refused | `interview-actions.limit.test.ts`* |
| 1d | Three growing events give each phrase once; a real repeat stays twice; restart keeps earlier text; late result ignored | `AudioRecorder.test.tsx` |
| 1e | 100,000 passes, 100,001 gives 413 without usage; the page saves the full text and shows the message; a failed save shows only the error | `app/api/audio/__tests__/limits.test.ts`, `page.too-long.test.tsx`* |
| 1f | Length wins, bytes win, no length, both capped at 300 | `lib/ai/__tests__/spend.test.ts` |
| 1g, 1h | Stored on with default off; stored off; key missing; unreadable with and without a last value; refusal happens before body, save, usage and AI | `lib/__tests__/featureGate.test.ts`*, the two route tests |
| 2a | For each generator: Gemini stalls before headers and in the body, Groq answers at 30 s (chat 25 s); both stall, ends at 45 s; late start ends at 52 s; no backup gets 45 s; arrived replies are recorded once | `lib/ai/__tests__/deadline.test.ts`*, `generators.deadline.test.ts`* |
| 2a | Transcription: retries and the second model share 45 s; a processing stall gives the basic note | `app/api/audio/__tests__/deadline.test.ts`* |
| 2b | Every caller passes a deadline; `maxDuration` literals in the root layout, AI routes and knowledge page | caller tests, `app/__tests__/max-duration.test.ts`* |
| 2c | Real client with fake `fetch`: a stall rejects at 8 and 15 s, never succeeds, and the next call works; a stalled re-index leaves the save successful | `lib/rag/__tests__/vectorStore.timeout.test.ts`* |
| 2d | First topic starts with little time; at 14 s the next stays pending, at 15 s it starts; own timeout marks it failed; finished ones stay | `lib/jobReady/__tests__/generation.test.ts`* |
| 2e | Exact texts; no provider or setting name when the exception has one; the CV sentence only for an AI failure after the save; CV file, limit and budget texts unchanged | route and action tests |
| 2e | Chat: question restored if the box is empty, new text kept, one bubble after sending again; non-JSON reply | `lib/__tests__/useRagChat.failure.test.ts`* |
| 2f | Both option values; a failed connect, then a working one | `lib/__tests__/mongodb.options.test.ts` |
| 3a-3c | Text, focus, link, pending state; `refresh` and `reset` both called; no error text shown, no log; global version without providers | `app/__tests__/error-pages.test.tsx`* |
| 4a-4c | 200 and 503 bodies and headers; a hang answers at 7 s; ten requests at once make one check; a new one after 30 s; `auth` and flags not called | `app/api/health/__tests__/route.test.ts`* |
| 5a-5c | Triggers, steps, permissions, SHAs, time limits, no `secrets.`; script run: ok, redirect, "not ok", 500, HTML with 200, third try works, three failures print the message | `app/__tests__/workflows.test.ts`* |
| 6a | Growth check; 20 runs with one busy process per core; a temporary quadratic version fails | `publicUser.test.ts` |

## E2E (local, fake services)
1. Main AI service stalls: the interview starts through the backup. Both stall: the message appears and the form is kept.
2. Type, paste and speak past 10,000 characters: the counter, refusal and full text are correct, also at phone width and with the keyboard only.
3. Notes chat fails: the question returns to the box, and sending works.
4. Switch each feature off in admin: the messages appear within 30 seconds, and an open interview can finish.
5. A page fails once: "Try again" recovers it. Break the root layout: the fallback appears.
6. Stop the database: health gives 503 within 8 seconds. Start it: 200 within about 30 seconds, without a restart.
7. After the build, the functions manifest shows 60 for pages, and 120 for `/admin/knowledge`.
8. In a clean clone without env files, run every CI step.
9. By the owner: speak on an Android phone, and run both workflows on GitHub.
