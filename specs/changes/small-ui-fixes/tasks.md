# Tasks: small-ui-fixes

One engineer (frontend-engineer) does all tasks in order; tasks 1 to 3 share `MockInterviewApp.tsx`. In each task write the listed test first and see it fail, then fix. Details are in `design.md`, cases in `test.md`.

## Implementation Checklist

- [ ] **1. Late timer tick** (item 7; depends on: none)
  - [ ] Failing test in `page.continue.test.tsx`
  - [ ] `deadlineRef` and `changeDeadline` in `app/mock-interview/MockInterviewApp.tsx`; no direct `setDeadline` call left
- [ ] **2. Position after Continue** (item 2; depends on: 1)
  - [ ] No-op `ResizeObserver` default in `jest.setup.ts`
  - [ ] Failing tests in `page.continue.test.tsx`; the existing "the view" cases stay unchanged
  - [ ] Extend the `justOpenedRef` effect in `MockInterviewApp.tsx`
- [ ] **3. Chat button during a live interview** (item 1; depends on: 2)
  - [ ] Failing tests for both attributes and the CSS rule
  - [ ] `MockInterviewApp.tsx`, `app/components/RagChatWidget.tsx`, `styles/globals.css`
- [ ] **4. Resend accepted** (item 3; depends on: none)
  - [ ] Failing tests in `InboxScreen.test.tsx`
  - [ ] `app/login/InboxScreen.tsx`
- [ ] **5. Topics tile** (item 5; depends on: none)
  - [ ] Failing tests in `useCvUpload.test.ts` and `JobReadyCard.refresh.test.tsx`
  - [ ] `app/components/home/useCvUpload.ts`, `app/components/home/JobReadyCard.tsx`
- [ ] **6. Navigation** (item 6; depends on: none)
  - [ ] Failing test in `Navigation.test.tsx`
  - [ ] `app/components/Navigation.tsx`: three `md` to `lg` changes, scrolling dropdown
- [ ] **7. Chat limits, server** (items 8a, 8b; depends on: none)
  - [ ] Failing tests for the text, the chat route and the reset route
  - [ ] `lib/rag/limits.ts`, `lib/ai/messages.ts`, both routes
  - [ ] One line with both limits in `RAG_CHAT_SETUP.md`, under the chat history note
- [ ] **8. Chat limits, page** (items 8a, 8c; depends on: 3, 7)
  - [ ] Failing tests for the hook and the widget
  - [ ] `lib/useRagChat.ts`, `app/components/RagChatWidget.tsx`
- [ ] **9. Verify** (depends on: 1 to 8)
  - [ ] `npx tsc --noEmit`, `npm test`, `npm run build`
  - [ ] Chrome checks from `test.md`
