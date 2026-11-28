# Tasks: home-signed-in-redesign

## Implementation Checklist
- [x] Create `lib/home/summary.ts` with `getFirstName`, `getGreeting`, `formatRelativeTime`, `getInitials`, `avatarColor`, `stripHtml`
- [x] Add `recentTopics`, `taskSummary`, `sharedSummary`, `interviewAverage` to `lib/home/summary.ts`
- [x] Create `lib/home/__tests__/summary.test.ts`
- [x] Create `app/components/home/useHomeData.ts` (per-source status, retry, flag-skipped sources, task list setter for optimistic updates)
- [x] Create `app/components/home/GreetingRow.tsx` (greeting, date, flag-gated quick-create links)
- [x] Create `app/components/home/StatTiles.tsx` (4 link tiles, loading/error, flag gating, horizontal scroll on phone)
- [x] Create `app/components/home/ContinueList.tsx` (recent topics, `buildTopicsHref`, loading/error/empty)
- [x] Create `app/components/home/SharedWithYou.tsx` (3 cards, View all, empty/skeleton/error)
- [x] Create `app/components/home/OpenTasksCard.tsx` (checkboxes, optimistic `toggleTask` with rollback, "+ N more")
- [x] Restyle `app/components/InterviewProgressWidget.tsx` to the compact card (latest score, sparkline, Revise-next chips, plan bar, Details link); keep gating, states, deep links
- [x] Extend `app/mock-interview/TrendChart.tsx` aria-label to include the values (keep `role="img"`; check `app/mock-interview/__tests__` for label assertions first)
- [x] Create `app/components/home/SignedInHome.tsx` composing the sections in the desktop and phone layouts
- [x] Modify `app/page.tsx`: render `SignedInHome` when authenticated; remove `RagChatMainStage` import/usage, `ragChatEnabled`, grouping/avatar helpers and unused state; remove guest assistant badge, tagline conditional, showcase section and AI Assistant feature card
- [x] Update `app/components/RagChatWidget.tsx` comments and reason for hidden-on-"/" (behaviour unchanged); fix `OPEN_RAG_CHAT_EVENT` comment
- [x] Update the `lib/useRagChat.ts` header comment
- [x] Grep for remaining `RagChatMainStage` importers, then delete `app/components/RagChatMainStage.tsx`
- [x] Create `app/components/__tests__/RagChatWidget.test.tsx` ("/" hidden, other path shown)
- [x] Create section tests under `app/components/home/__tests__/`
- [x] Update `app/components/__tests__/InterviewProgressWidget.test.tsx`
- [x] Update `app/__tests__/home-page.test.tsx`
- [x] Grep `FEATURE_FLAGS.md`, `RAG_CHAT_SETUP.md`, `QUICK_START.md` for home main-stage / assistant-tip wording and fix
- [ ] Run `npx tsc --noEmit`, `npm test`, `npm run build`

## Notes
- Order: helpers -> hook -> section components -> widget restyle -> page -> widget/comment cleanup and deletion -> tests -> docs.
- Delete `RagChatMainStage` only after grep shows `app/page.tsx` was its last importer (design check: it was; no tests of its own, only a jest.mock in home-page.test).
- Mono theme: do not use `bg-gradient-*`/`from-*` utilities on buttons or avatars (`.mono *` forces them to black). Do not use `text-slate-500` for content text.
- `getTopics`/`getTasks` swallow errors and return `[]`, so only rejections show error states; do not treat `[]` as an error.
- Dates from server actions can be `Date` or ISO string; always normalise through `new Date(x)`.
- The Guest mockup (`mockups/Guest.dc.html`) is for the follow-up change; do not implement it here.
