# Test Plan: small-ui-fixes

## Coverage Map
| # | Behaviour to assert | Test file | Mocks |
| - | ------------------- | --------- | ----- |
| 1 | The live card has `data-live-interview`; setup and feedback do not | `app/mock-interview/__tests__/page.continue.test.tsx` | interview actions |
| 1 | `data-rag-chat-closed` is there when closed and gone when open; the outer `div` keeps its `fixed` classes | `app/components/__tests__/RagChatWidget.test.tsx` | `useRagChat`, session |
| 1 | The rule sits inside `@media (width < 64rem)` and names both attributes (read as text, like `guestScroll.test.ts`) | `app/components/__tests__/RagChatWidget.css.test.ts` (new) | none |
| 2 | Card fits: one `scrollIntoView`, `start`. Card end below the viewport: `start`, then `end` | `page.continue.test.tsx` | interview actions, `getBoundingClientRect` |
| 2 | The observer callback after the card grows past the viewport scrolls to `end`, also when a missing question arrives | same | captured `ResizeObserver` |
| 2 | `it.each` wheel, touchmove, pointerdown, keydown: the observer is disconnected and the page no longer moves. Start never observes | same | same |
| 3 | Not sent, then accepted: heading "Check your inbox", new sentence with the address, green reply, no "couldn't send", no "we sent" | `app/login/__tests__/InboxScreen.test.tsx` | resend action |
| 3 | Refused: red box stays. Accepted, then refused: only the new error. Focus returns to the same button | same | same |
| 5 | `it.each` error reply, daily limit, lost connection, stall: `onStopped` once, `onFinished` never | `app/components/home/__tests__/useCvUpload.test.ts` | `fetch`, existing fake timers |
| 5 | Not called for done, partial, a refused upload, or an unmount (also when the reply comes later). A retry that stops again reports again | same | `fetch` |
| 5 | A stopped run reloads topics once and does not reload readiness; a completed run reloads topics once | `app/components/home/__tests__/JobReadyCard.refresh.test.tsx` | home and job-ready actions |
| 6 | Desktop links are `hidden lg:flex`; menu button group and dropdown are `lg:hidden`; the dropdown scrolls; the menu holds every destination | `app/components/__tests__/Navigation.test.tsx` | session, flags |
| 7 | A tick of the earlier interview inside the opening changes nothing: "End interview" is there, `endInterviewEarly` is not called. At its own deadline the new interview ends once | `page.continue.test.tsx` | interview actions, captured `setInterval` callback |
| 8a | Exact text of `chatMessageTooLong` | `lib/ai/__tests__/messages.test.ts` | none |
| 8a | 2,001 characters: no request, no bubble, text kept, error set. 2,000 plus outer spaces: sent. An edit that fits clears it; one that does not keeps it. Another error stays on edit | `lib/__tests__/useRagChat.limits.test.ts` (new) | `fetch`, `rag-actions` |
| 8a | A new error scrolls the conversation to its end, and so does sending again; the input has no `maxLength` | `RagChatWidget.test.tsx` | `useRagChat` |
| 8b | 413 with the same text; non-string message 400; `it.each` ids `""`, 101 characters, number, object: 400. `enforceAiUse` and `chat` not called. Missing id: 200 with a new id; 100 characters: accepted | `app/api/rag/chat/__tests__/route-limit.test.ts` | auth, flags, guard, pipeline |
| 8b | Same ids and a missing one: 400, `clearSession` not called. Valid id: 200 | `app/api/rag/chat/reset/__tests__/route.test.ts` (new) | auth, history |
| 8c | A valid stored id is sent unchanged; one of 101 characters is replaced and saved | `useRagChat.limits.test.ts` | `localStorage`, `fetch` |

## Notes
- **Item 7 set-up:** make the first interview "already finished", so Continue is offered. Capture its 1 s callback, move the mocked clock past its deadline, and call the callback from the mocked `getMyInterviewSessions`, which `openInterview` calls right after its state updates. Use the file's fake clock; no real waiting.
- **No new time-based assertions** beyond the fake clocks these files already use.
- **Only Chrome can check** (production build, stand-ins for outside services):
  - 1: at 375 and 768 px, scroll the live interview from top to bottom: nothing is covered, no light strip under the page, the chat opens and closes. At 1024 and 1280 px, on `/topics`, and after the interview, the button floats as before.
  - 2: Continue on a long interview at 375x667, 375x812, 768x1024 and 1280x850, with the camera refused and allowed, and with a missing question: box and "Submit answer" are on screen. A short interview opens at its top. Scrolling up by hand is never undone.
  - 6: `scrollWidth <= clientWidth` at 320, 375, 768, 820, 1023, 1024 and 1280 px, signed in and out. At 844x390 the open menu scrolls to its last link. What's new opens on screen at 768 px.

## Results
- `npx tsc --noEmit`: 0 errors. Jest in two shards: 465 suites, 6189 tests passed. `npm run build`: passes.
- Chrome, production build, with stand-ins for the database, AI, vector store and mail. The same scripts ran on `main` first, where they failed for every fixed item.

| Item | Result |
| ---- | ------ |
| 1 | Sweep of the whole page in 40 px steps at 375x667, 375x812, 768x1024 and 1280x850: the closed button never covers the answer box or "Submit answer". The chat opens in all four, and floats as before on `/topics` |
| 2 | Box and "Submit answer" on screen in the same four sizes with the camera refused and allowed, and at 375x667 with a question that arrives later. A short interview shows its top. Scrolling by hand is not undone after a resize |
| 3 | At 375, 768 and 1280 px: "Check your inbox", no red box, green reply, focus on the button |
| 4 | Five link variants: signed in, the message never appeared (same on `main`) |
| 5 | Creation stopped after 3 of 5 topics: tile says 3. After "Try again": 5 |
| 6 | No sideways scroll at 10 widths from 320 to 1280 px, signed in and out. At 844x390 the menu scrolls to its last entry |
| 7 | Tick forced into the opening: "End interview" is there and the clock is right |
| 8 | Refusals and accepted limits as in 8b, nothing stored or counted for a refusal. On the page: message, text kept, no request; gone once it fits; a stored id of 400 characters is replaced |

- Also checked in Chrome: failed question and failed scoring, the Report tab during a live interview, dragging the scrollbar, typing right after Continue, accepted then refused resend, stopping by the daily limit and by a lost connection, the opened interview ending once at its own time.
- **Known, minor:** below 1024 px, closing the chat at the end of the interview page leaves its button just below the screen, because the button goes back under the page. Nothing is covered.
- **Not checked:** the 3-minute no-progress stop in Chrome (covered by Jest), successful scoring, a real phone with its on-screen keyboard, other browsers, a screen reader, real outside services.
