# Proposal: daily-practice-voice

## Problem Statement
Daily Practice only accepts typed answers. Interview answers are spoken, so users want to practise by speaking. The mock interview already has a speak mode built on `app/components/AudioRecorder.tsx`; Daily Practice should reuse it.

## Goals
- Let a user dictate their Daily Practice answer into the existing textarea, then edit and submit it as usual.
- Reuse `AudioRecorder` unchanged and the existing submit action unchanged.
- Gate the feature behind a new flag `dailyPractice.voice` (default on).

## Non-Goals
- Any change to `AudioRecorder.tsx`, `app/api/audio/*`, `lib/audio/*`, or mock-interview internals.
- New API routes, new AI calls, new scoring path, or changes to `app/daily-practice-actions.ts`.
- Changing the typing experience or the existing 2000 character limit.
- Adding a recording-length limit (AudioRecorder enforces none; see design.md).

## Acceptance Criteria
- [ ] While the question is unanswered, a group labelled "Answer mode" sits beside the "Your answer" label with two buttons, "Type" and "Speak", each at least 36px tall, using aria-pressed. "Type" is pressed by default and no recorder is shown.
- [ ] Clicking "Speak" shows the AudioRecorder (live preview on) above the textarea; clicking "Type" hides it.
- [ ] When the recorder reports a transcript, it is appended to the textarea content separated by one space (no leading space when the textarea is empty), and the textarea stays editable.
- [ ] If the appended text would exceed MAX_LEN (2000), the textarea value is truncated to MAX_LEN and a polite (aria-live) notice "Your answer was trimmed to 2000 characters." is shown. The notice clears when the user edits the textarea or a later append fits.
- [ ] A recorder error is shown in the card's existing role="alert" line.
- [ ] While submitting, the toggle buttons are disabled and the recorder is disabled.
- [ ] Once the question is answered (completed state), neither the toggle nor the recorder is rendered.
- [ ] Submit sends exactly the textarea text (typed, dictated, or edited) to the existing `submitDailyPractice` action, unchanged.
- [ ] Clicking the microphone or toggle buttons never submits the form.
- [ ] The Type/Speak toggle is not rendered when `dailyPractice.voice` is false, or when `audioNotes.enabled` is false.
- [ ] `dailyPractice.voice` exists in `lib/featureFlags.ts` (env `NEXT_PUBLIC_FF_DAILY_PRACTICE_VOICE`, default on), `lib/admin/flagMeta.ts`, and `FEATURE_FLAGS.md`.
- [ ] `AudioRecorder.tsx`, `app/api/audio/*`, `lib/audio/*` and mock-interview files are unmodified (git diff).

## Background
- `app/components/home/DailyPracticeCard.tsx` is a client component: question, a form with label "Your answer", a textarea (`MAX_LEN = 2000`, `MIN_LEN = 20`), a Submit button, a completed state, and a `role="alert"` error line.
- `app/components/AudioRecorder.tsx` takes `onTranscriptionComplete`, `onError`, `showLivePreview`, `disabled`. It uses the browser Web Speech API (`SpeechRecognition`/`webkitSpeechRecognition`, en-US), not the server. It shows its own "not supported" box on unsupported browsers. It has no maximum duration. Its buttons have no `type` attribute, so inside a `<form>` they would submit it.
- `/api/audio/transcribe` (auth, `enforceAiUse("audio")`, spend cap, `MAX_AUDIO_BYTES`/`MAX_AUDIO_SECONDS` in `lib/audio/limits.ts`) exists but nothing in `app/` or `lib/` calls it; the mock interview speak mode (`app/mock-interview/page.tsx`) uses AudioRecorder the same way.
