# Signoff: small-ui-fixes

Generated: 2026-12-30T14:22:34Z
Branch: feature/small-ui-fixes (HEAD 961e814, base 5395472)

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | pass | All tasks ticked |
| 2 Spec conformance | pass | Changed files match design.md; item 4 is skipped as the proposal explains |
| 3 Acceptance criteria | pass | See below. Layout results are the Chrome checks recorded in test.md; this review did not repeat them |
| 4 Safety and hygiene | pass | Both chat routes still check the session; no new env vars, dependencies or debug output |
| 5 Jest | pass | 465 suites, 6189 tests, run as two shards |
| 6 Type-check and build | pass | tsc and npm run build exit 0 |

## Acceptance Criteria
M = app/mock-interview/MockInterviewApp.tsx, C = app/mock-interview/__tests__/page.continue.test.tsx.

- [x] **1** Closed chat button does not cover the live interview below 1024 px: `styles/globals.css:290-296`, `app/components/RagChatWidget.tsx:54`, `M:1268` (C:366, RagChatWidget.test.tsx, RagChatWidget.css.test.ts; layout: Chrome)
- [x] **2** Answer box on screen after Continue; a card that fits opens at its top: `M:453-472` (C:284-364; layout: Chrome)
- [x] **3** Accepted resend replaces the red box and heading: `app/login/InboxScreen.tsx:56`, `:126`, `:140-163` (InboxScreen.test.tsx, "resend after the first email was not sent")
- [x] **5** Topics tile refreshes when creation stops early: `app/components/home/useCvUpload.ts:83-90`, `:101`, `:169`, `:185`, `app/components/home/JobReadyCard.tsx:64-65` (useCvUpload.test.ts "onStopped", JobReadyCard.refresh.test.tsx)
- [x] **6** Navigation switches to the menu below 1024 px, and the menu scrolls: `app/components/Navigation.tsx:152`, `:318`, `:345` (Navigation.test.tsx "widths"; layout: Chrome)
- [x] **7** A late tick of the earlier interview is ignored: `M:429`, `M:940-946` (C:518)
- [x] **8a** Long message is not sent, is explained and stays in the box: `lib/useRagChat.ts:54`, `:78-81`, `lib/ai/messages.ts:20-21` (useRagChat.limits.test.ts, messages.test.ts)
- [x] **8b** API limits apply before usage, AI and database: `app/api/rag/chat/route.ts:42-52`, `app/api/rag/chat/reset/route.ts:24-30` (route-limit.test.ts, reset/__tests__/route.test.ts)
- [x] **8c** Valid stored ids are kept, others replaced: `lib/useRagChat.ts:60-65` (useRagChat.limits.test.ts)

## Known issues
- Below 1024 px, closing the chat at the end of the interview page leaves its button just below the screen. Nothing is covered.
- Not checked in Chrome: the 3-minute no-progress stop (covered by Jest), successful scoring, a real phone with its on-screen keyboard, other browsers, a screen reader, real outside services.
- Browsers without `:has()` keep the floating button, as before.
