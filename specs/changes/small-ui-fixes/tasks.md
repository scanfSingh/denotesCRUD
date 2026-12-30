# Tasks: small-ui-fixes

One engineer (frontend-engineer) does all tasks in order; tasks 1 to 3 share `MockInterviewApp.tsx`. In each task write the listed test first and see it fail, then fix. Details are in `design.md`, cases in `test.md`.

## Implementation Checklist

- [x] **1. Late timer tick** (item 7; depends on: none)
  - [x] Failing test in `page.continue.test.tsx`
  - [x] `deadlineRef` and `changeDeadline` in `app/mock-interview/MockInterviewApp.tsx`; no direct `setDeadline` call left
- [x] **2. Position after Continue** (item 2; depends on: 1)
  - [x] No-op `ResizeObserver` default in `jest.setup.ts`
  - [x] Failing tests in `page.continue.test.tsx`; the existing "the view" cases stay unchanged
  - [x] Extend the `justOpenedRef` effect in `MockInterviewApp.tsx`
- [x] **3. Chat button during a live interview** (item 1; depends on: 2)
  - [x] Failing tests for both attributes and the CSS rule
  - [x] `MockInterviewApp.tsx`, `app/components/RagChatWidget.tsx`, `styles/globals.css`
- [x] **4. Resend accepted** (item 3; depends on: none)
  - [x] Failing tests in `InboxScreen.test.tsx`
  - [x] `app/login/InboxScreen.tsx`
- [x] **5. Topics tile** (item 5; depends on: none)
  - [x] Failing tests in `useCvUpload.test.ts` and `JobReadyCard.refresh.test.tsx`
  - [x] `app/components/home/useCvUpload.ts`, `app/components/home/JobReadyCard.tsx`
- [x] **6. Navigation** (item 6; depends on: none)
  - [x] Failing test in `Navigation.test.tsx`
  - [x] `app/components/Navigation.tsx`: three `md` to `lg` changes, scrolling dropdown
- [x] **7. Chat limits, server** (items 8a, 8b; depends on: none)
  - [x] Failing tests for the text, the chat route and the reset route
  - [x] `lib/rag/limits.ts`, `lib/ai/messages.ts`, both routes
  - [x] One line with both limits in `RAG_CHAT_SETUP.md`, under the chat history note
- [x] **8. Chat limits, page** (items 8a, 8c; depends on: 3, 7)
  - [x] Failing tests for the hook and the widget
  - [x] `lib/useRagChat.ts`, `app/components/RagChatWidget.tsx`
- [x] **9. Verify** (depends on: 1 to 8)
  - [x] `npx tsc --noEmit`, `npm test`, `npm run build`
  - [x] Chrome checks from `test.md`
