# Design: daily-practice-voice

## Approach
Add a Type/Speak toggle to `DailyPracticeCard` and, in Speak mode, render the existing `AudioRecorder` (`showLivePreview`) above the textarea. Its `onTranscriptionComplete` appends to the `answer` state; the user edits and submits through the existing form and `submitDailyPractice(answer)`. All state is local to the card; no server code changes.

Because AudioRecorder's buttons have no `type`, they default to submit. The recorder is therefore rendered OUTSIDE the `<form>`: the card renders the label row (label + toggle) and recorder as siblings above the form, and the form keeps the textarea, hint and Submit button. The label still targets the textarea via `htmlFor`, so "Your answer" labelling is unchanged. This satisfies "AudioRecorder reused as-is"; no edit to it is needed.

## Decisions (self-approved; deviations from the brief)
1. **Limit is 2000, not 1500.** The card's existing `MAX_LEN` is 2000 and typing behaviour must not change. Truncation uses `MAX_LEN` and the notice text interpolates it: "Your answer was trimmed to 2000 characters."
2. **`/api/audio/transcribe` is not used.** AudioRecorder transcribes in the browser via the Web Speech API and makes no network call to that route. So no server auth, `enforceAiUse("audio")`, spend cap, or size/duration limit applies to this feature, and no new AI cost is incurred. (In Chrome the browser itself may send audio to its speech service; unchanged from mock interview.) Not wiring the route is deliberate: that would need a new recorder or edits to AudioRecorder, which are out of scope.
3. **No recording limit.** AudioRecorder enforces none and `lib/audio/limits.ts` limits apply only to the unused route. None is invented. The 2000-char truncation bounds the stored answer.
4. **Audio flag gate = `audioNotes.enabled`.** It is the only audio-related flag (no interview voice flag exists; `interview.video` is about the webcam). The mock interview speak mode checks no audio flag. Toggle shown only when `dailyPractice.voice && audioNotes.enabled`.
5. **Browser support:** if SpeechRecognition is unsupported, AudioRecorder shows its own message in Speak mode; the user can switch back to Type. Not hidden up front (would need detection logic duplicating the component).
6. **Notice and errors:** onError sets the existing `error` state (role="alert"). Picking a mode or a successful append clears `error`. The trim notice is a separate `<p aria-live="polite">`.
7. Toggle buttons use `type="button"`, `min-h-[36px]`, `aria-pressed`, card's existing slate/indigo classes (no mono-safe requirement outside app/admin).

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| app/components/home/DailyPracticeCard.tsx | modify | mode state, toggle, recorder, append/truncate handler, trim notice, restructure so recorder is outside `<form>` |
| lib/featureFlags.ts | modify | add `dailyPractice.voice` |
| lib/admin/flagMeta.ts | modify | add `"dailyPractice.voice"` entry, `needs: ["dailyPractice.enabled", "audioNotes.enabled"]` |
| FEATURE_FLAGS.md | modify | document flag and its dependence on `audioNotes.enabled` |
| app/components/home/__tests__/DailyPracticeCard.test.tsx | modify | add voice tests; mock AudioRecorder |

Not touched: AudioRecorder.tsx, app/api/audio/*, lib/audio/*, lib/interview/*, app/interview-actions.ts, app/api/interview/*, app/mock-interview/*, app/daily-practice-actions.ts.

## Data Model
None.

## Server Actions / API
| Name or route | Auth required | Input | Output |
| ------------- | ------------- | ----- | ------ |
| submitDailyPractice (existing, unchanged) | yes (existing) | answer string | existing result |
| getTodayPractice (existing, unchanged) | yes (existing) | none | existing view |

No new routes or actions.

## UI
`DailyPracticeCard` stays a client component. In the `assigned` state:
- Row: `<label htmlFor="daily-practice-answer">Your answer</label>` + `<div role="group" aria-label="Answer mode">` with "Type" and "Speak" buttons (only when voice is available).
- Speak mode: `<AudioRecorder showLivePreview disabled={submitting} onTranscriptionComplete={append} onError={setError} />` above the form.
- Form: textarea, hint, trim notice, Submit.
- `append(t)`: `next = answer.trim() ? answer + " " + t : t` (existing text kept as-is; transcript trimmed); if `next.length > MAX_LEN` then slice to MAX_LEN and set notice, else clear notice. Textarea `onChange` clears the notice. If the toggle is unavailable (flag off) mode is forced to Type.
- Completed state: no toggle, no recorder.

## Feature Flag / Env
- `dailyPractice.voice`: `process.env.NEXT_PUBLIC_FF_DAILY_PRACTICE_VOICE !== "false"` (default on), in `lib/featureFlags.ts` with `flagMeta` entry and `FEATURE_FLAGS.md` section. Effective only with `dailyPractice.enabled` and `audioNotes.enabled`.
- No new secrets or env vars beyond the flag.
