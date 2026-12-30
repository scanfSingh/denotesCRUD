# Design: reliability-basics

## UX

Text lives in `proposal.md`. **New** marks added wording.

### Answer box and practice retry (1a-1d; one shared form)
- **Counter:** own line under the textarea from 9,000 trimmed characters, `text-xs text-slate-300`.
- **Over 10,000:** same format, `font-medium text-red-400`; textarea `border-red-400 focus:border-red-400` and `aria-invalid`. No `maxLength`.
- **Submit** stays enabled. `submitAnswer` checks length first and sends nothing if too long. Resending saved text skips this check (1c).
- **Refusal:** in `LiveSlot`; text and retry mode kept, focus in the box. Remove it once the text fits. On a repeat, clear the slot and set it next frame, so it is announced again.
- **Server refusal:** looks the same; its code needs `notice("open")` in `liveNoticeFor`.
- **Screen readers:** add the counter to the box's `aria-describedby`, keeping existing ids. An always-mounted `sr-only` `role="status"` repeats it only on crossing 9,000 or 10,000, after a 1-second pause.

### Audio Notes (1e)
- Once saved, show the message in the top message area **instead of** the green box: `mb-6 p-4 bg-yellow-100 border border-yellow-400 text-yellow-800 rounded-lg`.
- If saving fails, show only the existing red error.
- Wrap these boxes in one always-mounted `role="status"`. Focus stays.

### Error pages (3a-3c)
```
        Something went wrong        h1
     This page didn't load ...      p
     [Try again]  [Go to home]      stacked on phones
```
- **Look:** as `app/u/[slug]/not-found.tsx`: centred `main`, `bg-slate-950`, `text-xl` heading, `text-slate-300` text. `BTN.primary` and `BTN.neutral` colours, `min-h-11`.
- **Theme:** always dark. `dark:` follows the device, not the theme switch (`tailwind.config.ts` is not loaded).
- **Focus ring:** `focus-visible:outline-2 outline-offset-2 outline-purple-400`; the B&W theme blackens button rings.
- **Focus:** the `h1` (`tabIndex={-1}`, `aria-describedby` the text) on mount and whenever `error` changes, so repeated failures are read again.
- **Try again:** `router.refresh()` and `reset()` in one transition; `reset()` alone does not refetch. Pending: "Trying again..." (**new**), `aria-disabled`.
- **Go to home:** plain `<a href="/">`, so it works when Home failed.
- **global-error:** same content in its own `<html lang="en">` and `<body>`, with `<title>`, `globals.css` and inline fallback colours. "Try again" reloads the page. No providers or router.

### Switched off (404), could not check (503), 2e
- **Interview setup:** existing `setupError` line above the start button, plus `role="alert"`. Keep the form and file. Use `aria-disabled` while starting, so focus stays.
- **Notes chat:** existing error line under the messages, plus `role="alert"`. The box is read-only while waiting, so focus stays.
- Non-JSON or lost replies show the 2e text, without "Your CV is saved."

### Flags
- **1b:** "Your text is still in the box" is untrue if time ends during a server refusal: the form closes.
- **2e, notes chat:** sending clears the question, so trying again means retyping. Proposal: put a failed question back in the empty input.

## Technical design

### Approach
Small changes in place, plus three small server modules. Every AI entry point notes its start time first and passes one end time down as an argument. Rejected: one shared Gemini/Groq client, which would rewrite five tested generators.

### Contracts: part 1
- `lib/interview/messages.ts`: `MAX_ANSWER_CHARS = 10_000`, `ANSWER_COUNTER_FROM = 9_000`, `answerTooLong(n)`, `answerCounter(n)`. Numbers use `en-US` format.
- `types/interview.ts`: new failure code `"ANSWER_TOO_LONG"`.
- `submitInterviewAnswer`: over the limit, never call `saveAnswer`. Read the session. If the trimmed stored answer at `turnIndex` equals the text, continue through `explainRefusedAnswer` (1c); otherwise refuse. `retryInterviewAnswer` refuses right after `readAnswer`.
- `lib/audio/limits.ts`: `MAX_PROCESS_CHARS = 100_000`. The process route checks it before the `skipAI` branch and stops returning `details`. The page reacts to status 413.
- `recordTranscriptionSpend`: with a reported length, `max(length, bytes / 4000)`; the method is `duration` when the length wins or ties, else `estimated-bytes`.
- `lib/featureGate.ts`: `featureGateResponse(path: "interview.enabled" | "ragChat.enabled"): Promise<NextResponse | null>`. `null` means on, else 404 or 503 with `{ error }`. Texts live in `lib/ai/messages.ts` (client-safe). Call it directly after the sign-in check.
- **Flags:** `getFeatureFlags()` already returns the last value read and throws when there is none. The gate calls it directly; other callers do not change. Both flags head their groups, and a key missing from the stored document gets its default.
- **AudioRecorder:** `event.results` holds the whole recognition session. Rebuild its final text on each event instead of appending. When recognition ends and restarts, move it to a "committed" ref. Clear both on start; ignore results after stop. A phrase still being recognised at a restart is kept. When the microphone is refused, stop restarting; spoken text stays for Stop. Remove the `includes` check.

### Contracts: part 2
`lib/ai/deadline.ts` takes `withTimeout` and `requestTime` unchanged from `lib/interview/generator.ts`, which then imports them. `AI_DEADLINE_MS` and `AI_PRIMARY_MS` stay in `finishConfig.ts`.

```ts
REQUEST_END_MS = 52_000; CHAT_PRIMARY_MS = 25_000; MIN_TOPIC_START_MS = 15_000;
interface AiCallOptions { deadlineAt?: number; primaryMs?: number }
aiDeadline(requestStartedAt: number): number // min(now + 45 s, start + 52 s)
requestTime(deadlineAt, hasBackup, primaryMs = AI_PRIMARY_MS)
withTimeout(timeoutMs, run: (signal?) => Promise<T>): Promise<T>
```

- **Request start:** routes and actions begin with `const startedAt = Date.now()`. Call `aiDeadline(startedAt)` just before the AI work.
- **New last parameter `options: AiCallOptions = {}`:** `generateAnswer`, `generateJsonText`, `generateLearningInsights`, `generateRevisionTip`, `scorePracticeAnswer`, `planCv`, `runBatch`, `transcribeAudio`. Interview start passes the existing option.
- `chat(userId, sessionId, question, { startedAt })` sets the deadline before the search, wraps the search in `withTimeout`, and uses `CHAT_PRIMARY_MS`.
- **Body reading:** `fetch` and `res.text()` both run inside `withTimeout`.
- **OpenAI SDK:** pass `signal`; default retries stay, bounded in total by the signal and the race. Both transcription models share one deadline.
- **Spend:** `recordTokenSpend` stays after `withTimeout`, so arrived replies are recorded.
- **`runBatch`:** before each later topic, stop when under 15 seconds remain. Pass `primaryMs = min(30 s, 2/3 of the time left)`, leaving time for the backup.
- **2e:** routes and actions return constants from `lib/ai/messages.ts`, never `error.message`. Interview start answers 503. Only the first-question call has its own `catch` with "Your CV is saved."; a CV already on file counts as saved. `parseResumeFile` errors keep their text and 400; a PDF or DOCX library error becomes "We couldn't read that file. Save it again as a PDF or Word (.docx) file and try once more." (`lib/interview/resumeParser.ts`). `syncMyNotesToRag` returns its existing generic text.
- **Notes chat:** on any failure, `setInput(prev => prev.trim() ? prev : question)`. If restored, remove that question's bubble, so sending again shows it once. A new conversation ignores replies to earlier questions. Remove the unused `retry`.

**maxDuration.** Server actions use the page's value; the nearest layout or page wins. So `export const maxDuration = 60` goes into `app/layout.tsx`:

- AI in actions: `/` (daily practice), `/job-match`, `/mock-interview` (already set).
- Index only: every page except home (notes chat sync), and pages that save notes or topics.
- `/topics` and `/profile`: AI only through routes.

Routes do not inherit: add it to `/api/audio/process`; the other AI routes have it. `/admin/knowledge` gets 120, like the ingest route.

**Upstash.** The client reads a `signal` function once per call, before its retries, and rejects on abort. An aborted plain signal looks like success. Keep two cached clients in `vectorStore.ts`: read (query, info) 8 s, write (upsert, reset) 15 s, each with `signal: () => AbortSignal.timeout(ms)` and `retry: { retries: 2 }`, whose waits add under 0.2 s.

**MongoDB.** Set `connectTimeoutMS: 10_000` and `serverSelectionTimeoutMS: 15_000` in `lib/mongodb.ts`. `lib/auth.ts` uses this client too; there is no adapter. After a failed attempt the next request starts a new one.

### Contracts: part 3
`app/components/ErrorContent.tsx` holds the text and buttons: `{ error, onRetry, pending? }`. `app/error.tsx` calls `startTransition(() => { router.refresh(); reset(); })`. `app/global-error.tsx` calls `window.location.reload()`. The CSP allows inline styles.

### Contracts: part 4
`lib/health.ts`: `isDatabaseUp(): Promise<boolean>`, `HEALTH_TTL_MS = 30_000` (from the check's start), `HEALTH_TIMEOUT_MS = 7_000`. One stored `{ startedAt, result: Promise<boolean> }` is shared by all requests. It races `connect()` plus `db().command({ ping: 1 })` against the timer, never rejects, and swallows a late failure. The route exports `dynamic = "force-dynamic"`, takes no request argument and sends `Cache-Control: no-store`. No middleware or Java switch affects it. Seven seconds covers a normal cold connection; the workflow retries the rest.

### Contracts: part 5
- **`ci.yml`:** `checkout` and `setup-node` with the SHAs from `deploy-java-api.yml`; Node 22 (meets the sharp and Jest requirements); npm cache; 20 minutes. Steps: `npm ci`, `npx next typegen`, `npx tsc --noEmit`, `npm test -- --ci`, `npm run build`. `next-env.d.ts` needs typegen's file.
- **Build:** needs network for a Google font. Leave `MONGODB_URI` unset: a dummy address would wait 15 seconds per read.
- **`uptime.yml`:** one inline bash step, no checkout, 5 minutes. `HEALTH_URL` and `RETRY_WAIT` default to the real values; only tests override them. `curl -sS -L --proto-redir '=https' --max-time 15`; require 200 and a `"status":"ok"` match.
- **Tests:** without a YAML parser, Jest checks the text, extracts the `run` block and runs it with `bash -e` against a local server.

### Contracts: part 6
Measure `process.cpuUsage()`, so other processes barely count. Take the best of 3 at 1/64, 1/8 and full size. Each step may cost at most 24 times the previous one, with a 4 ms floor. Linear growth is 8 times, quadratic 64. Tried with every core busy: today's code used at most 28% of the limit, and a quadratic version failed within seconds.

Harden `page.test.tsx:373` too: 10-second wait, 15-second test timeout.

### Commands
As in `CLAUDE.md`. Today `tsc` and all 5,164 tests pass; the build was not run.

### Risks
- **Speech:** some mobile browsers may report growing phrases as separate results. Check 1d on a real Android phone.
- **Re-index:** it clears before writing, so a timeout can leave a user's index incomplete until the next edit or sync.
- **Platform time:** startup before our code is not measured; the last 8 seconds are the reserve.
