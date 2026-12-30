# Design: small-ui-fixes

## Approach
Seven independent fixes inside existing files. No flag, dependency, environment variable or stored-data change. Numbers match `proposal.md`; item 4 is skipped.

### 1. Chat button during a live interview
`RagChatGate` renders right after the page in `app/providers.tsx`, so an unfixed button lands under the page content.
- The live card in `MockInterviewApp` gets `data-live-interview`. The widget's outer `div` gets `data-rag-chat-closed` only while the panel is closed.
- One rule in `styles/globals.css`, next to the existing `html:has([data-guest-home])`. It is outside any layer, so it wins over the Tailwind classes:

```css
@media (width < 64rem) {
  body:has([data-live-interview]) [data-rag-chat-closed] {
    position: static;
    padding: 0 1.5rem 1.5rem;
    background: var(--color-slate-950);
  }
}
```
- The background equals the interview page's `bg-slate-950`, so the page just looks 80 px longer. No negative margin: the page's bottom padding (40 px) is smaller than the button (56 px), so it would touch the card.
- The open panel stays fixed. The rule also applies on the other tabs of that page while the interview is live, so the button does not jump between tabs.
- Rejected: a shared React signal. It adds state between two unrelated components for a layout rule.

### 2. Position after Continue
Extend the existing `justOpenedRef` effect (`[phase, sessionId]`, still after the focus and countdown effects):
1. `card.scrollIntoView({ block: "start" })`, as today.
2. `showEnd()`: if `card.getBoundingClientRect().bottom > window.innerHeight`, call `card.scrollIntoView({ block: "end" })`. The form is always the card's last part; without a form it is the message slot with its buttons. So no new ref is needed.
3. A `ResizeObserver` on the card calls `showEnd()` on each size change. This covers the camera and voice texts, and a missing question whose form appears later.
4. Stop at the first `wheel`, `touchmove`, `pointerdown` or `keydown` on `window`, and in the effect cleanup. After that the page never moves by itself.

Observing the size needs no waiting time and no list of causes. jsdom has no `ResizeObserver`: add a no-op default in `jest.setup.ts` rather than a check in the page.

### 3. Resend accepted
`useResend` also returns `accepted`: false at first, true after a successful reply, never reset. `InboxScreen` uses `const inboxView = emailSent || accepted` for the heading, the second paragraph and the button style. `NewLinkForm` ignores the new value.

| State | Heading | Under it |
| ----- | ------- | -------- |
| `emailSent` | unchanged | unchanged, also after a resend |
| not sent, not accepted | unchanged | unchanged red box |
| not sent, accepted | Check your inbox | "Look for an email to {address}. If it arrives, open the link in it, then choose your password." Then the existing "It can take a few minutes. If you can't see it, check your spam folder." |

The wording depends only on the reply, which is the same for every address. A later refusal appears only in the result box under the button. The button must stay the same element, so it keeps focus.

### 5. Topics tile
`useCvUpload` gets a fourth optional argument, `onStopped?: () => void`: called once per generating run of this page that ends by an error reply, a lost connection or the stall timer.
- One helper, `stopEarly(run)`, returns if `run` is not the current one, otherwise calls `end(run)` and `onStopped`. The three places above use it. The identity check prevents a second call and any call after unmount.
- `JobReadyCard` passes `() => onTopicsChanged?.()`, with no readiness reload. `CvSection` passes nothing.
- Uploads do not report: they create no topics, and a refused upload would only make the tile reload.

### 6. Navigation
In `Navigation.tsx` change `md` to `lg` in three places: desktop links, menu button group, menu dropdown. The dropdown also gets `max-h-[calc(100dvh-4rem)] overflow-y-auto`: wide but low screens now use the menu, and it must scroll to its last link. `WhatsNew` keeps its own `md` rule, because its 384 px panel fits from 768 px in both layouts. Nothing else depends on the switch.

### 7. Late timer tick
Add `deadlineRef` and `changeDeadline(ms: number | null)`, which sets the ref and the state together. It replaces every `setDeadline` call, and `clearLiveState()` calls `changeDeadline(null)` first. `tick` returns at once when `deadlineRef.current !== deadline` (its own value). `handleEnd` still reads `autoEndedRef` before `resetToSetup`, so `ranOut` is unchanged.

### 8. Chat limits
New client-safe `lib/rag/limits.ts` (like `lib/audio/limits.ts`):
- `MAX_CHAT_MESSAGE_CHARS = 2_000`, `MAX_CHAT_SESSION_ID_CHARS = 100`
- `isChatSessionId(value: unknown): value is string` (1 to 100 characters)

`lib/ai/messages.ts`: `chatMessageTooLong(n: number)` returns "Your message is too long: 2,001 characters. The limit is 2,000. Shorten it and send it again. Your text is still in the box."

| Route | Check, in this order, before `enforceAiUse` or the database | Reply |
| ----- | ----- | ----- |
| chat | message not a string, or empty after trimming | 400 `'message' is required` (as today) |
| chat | trimmed length over the limit | 413 `{ error: chatMessageTooLong(n) }` |
| chat | id `undefined` or `null` | new id, as today |
| chat, reset | any other id that fails `isChatSessionId` (in reset also a missing one) | 400 `'sessionId' must be a string of 1 to 100 characters` |

`useRagChat`: `sendMessage` checks the trimmed length first; if too long it sets a separate `tooLong` text and returns, with no request, bubble or change to the box. The hook returns `error: tooLong ?? error`. `setInput` clears `tooLong` once the trimmed text fits; sending and reset clear it too. Other errors stay on edit, as today. A stored id that fails `isChatSessionId` is replaced and saved.

`RagChatWidget`: add `error` to the scroll effect's dependencies, so the alert is visible in a long conversation. Sending also scrolls to the end, because a repeated refusal has the same text. No `maxLength`: it would shorten pasted text silently.

## Impacted Files
| File | Items |
| ---- | ----- |
| `app/mock-interview/MockInterviewApp.tsx` | 1, 2, 7 |
| `app/components/RagChatWidget.tsx` | 1, 8 |
| `styles/globals.css` | 1 |
| `jest.setup.ts` | 2 |
| `app/login/InboxScreen.tsx` | 3 |
| `app/components/home/useCvUpload.ts`, `JobReadyCard.tsx` | 5 |
| `app/components/Navigation.tsx` | 6 |
| `lib/rag/limits.ts` (new), `lib/ai/messages.ts`, `lib/useRagChat.ts` | 8 |
| `app/api/rag/chat/route.ts`, `app/api/rag/chat/reset/route.ts`, `RAG_CHAT_SETUP.md` | 8 |

Tests are listed in `test.md`.

## Risks
- **Layout is not testable in jsdom.** Items 1, 2 and 6 need the Chrome checks in `test.md`.
- **Old browsers without `:has()`** keep the floating button, as today.
- **Item 2:** browser scroll anchoring may also react to a size change; both aim at the same position. When the card does not fit, its header and timer start above the screen, as the proposal accepts.
- **Item 5:** a batch still being saved when the connection is lost is counted only at the next refresh.
- **Item 8:** a page loaded before the deploy gets the 413 text from the server and puts the message back in the box. No stored conversation changes.
