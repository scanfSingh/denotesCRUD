# Tasks: daily-practice-voice

## Implementation Checklist
- [x] Add `voice` to `dailyPractice` in `lib/featureFlags.ts` (env `NEXT_PUBLIC_FF_DAILY_PRACTICE_VOICE`, default on, with doc comment)
- [x] Add `"dailyPractice.voice"` to `lib/admin/flagMeta.ts` (label "Voice answers", needs `dailyPractice.enabled` and `audioNotes.enabled`)
- [x] Document the flag in `FEATURE_FLAGS.md` (default, env var, dependency on `audioNotes.enabled`, browser Web Speech note)
- [x] In `DailyPracticeCard.tsx`: add `mode` state and `voiceOn = flags.dailyPractice?.voice && flags.audioNotes?.enabled`
- [x] In `DailyPracticeCard.tsx`: render the "Answer mode" Type/Speak group beside the label (aria-pressed, `type="button"`, `min-h-[36px]`, disabled while submitting)
- [x] In `DailyPracticeCard.tsx`: render `AudioRecorder` (showLivePreview, `disabled={submitting}`, onError -> existing error state) in Speak mode, outside the `<form>`
- [x] In `DailyPracticeCard.tsx`: implement append handler with space separation, truncation to `MAX_LEN` and the polite trim notice; clear notice on textarea edit
- [x] Extend `app/components/home/__tests__/DailyPracticeCard.test.tsx` per test.md
- [x] Run `npx tsc --noEmit` and `npm test -- app/components/home/__tests__/DailyPracticeCard.test.tsx`

## Notes
- Do not edit AudioRecorder.tsx or any file listed under Non-Goals; confirm with `git diff --stat`.
- Recorder must stay outside the form (its buttons lack `type="button"`).
- Existing tests set `flags = { dailyPractice: { enabled, reminders } }` with no `voice`/`audioNotes`; the toggle must be absent then (undefined is falsy) so existing tests pass unchanged. New tests add `voice: true` and `audioNotes: { enabled: true }`.
