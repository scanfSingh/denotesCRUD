# Proposal: small-ui-fixes

## Problem Statement
Eight small interface problems were reported. Each was checked first in Chrome on a production build of `main` (5395472), with stand-ins for the database, the AI services and the mail service.

| # | Report | On `main` |
| - | ------ | --------- |
| 1 | Notes chat button covers part of the interview answer area | Happens at 375 and 768 px: it covers "Submit answer" |
| 2 | Continue opens a long interview with the answer box below the screen | Happens at 375x812 (box starts at 936) and 375x667; at 1280x850 the box is cut off |
| 3 | The red "couldn't send" box stays after a successful resend | Happens |
| 4 | Signing in from an expired confirmation link flashes "Invalid email or password" | **No longer happens** since `sign-in-hardening`: five link variants, no flash. Skipped |
| 5 | Topics tile keeps the old count when topic creation stops part-way | Happens: 3 topics stored, tile says 0 |
| 6 | Pages scroll sideways at 768 px | Happens on every page when signed in: 60 px at 768, 8 px at 820, none from 850 |
| 7 | Continue can mark the next interview as "Time's up" | Happens when a timer tick is forced into that moment |
| 8 | No maximum length for the chat message and its session id | Confirmed |

## Goals
Fix 1, 2, 3, 5, 6, 7 and 8, and change nothing else.

## Non-Goals
- Item 4, which is already fixed.
- Any redesign, new feature, flag, environment variable, dependency, or change to stored data.

## Acceptance Criteria
- [ ] **1** At 375 and 768 px, the closed chat button never covers the answer box, "Submit answer" or the buttons of the message slot during a live interview, at any scroll position. The chat stays reachable on that page, and the button is unchanged at 1280 px, on other pages and outside a live interview.
- [ ] **2** After Continue on a long interview, the whole answer box and "Submit answer" are on screen at 375x667, 375x812, 768x1024 and 1280x850, without the user scrolling. When everything already fits, the page still opens at the top of the interview.
- [ ] **3** After a resend is accepted, neither the red box nor the heading "We couldn't send your email" is shown; the green reply and the address are. The page does not claim that an email was delivered. A refused resend keeps the red box, and a refused one after an accepted one shows only its own error. Focus stays on the button.
- [ ] **5** When topic creation on home stops before its end (error, limit, no connection, or no progress), the Topics tile shows the topics saved so far without a reload. A completed run refreshes the tile once, as before.
- [ ] **6** No page scrolls sideways because of the navigation bar at any width from 320 to 1280 px, signed in or out. At 1280 px the bar looks as before. Every destination stays reachable at every width.
- [ ] **7** A timer tick that belongs to the earlier interview never changes the one just opened: no "Time's up", "End interview" is available, nothing is submitted. An interview whose own time runs out still ends by itself, once.
- [ ] **8a** A chat message over 2,000 characters after trimming is not sent by the page. A message says it is too long, gives its length and the limit, and the text stays in the box. It goes once the text fits.
- [ ] **8b** The chat API refuses a longer message with status 413 and the same text, and a session id that is not a string of 1 to 100 characters with status 400, before any limit is used up, AI call or database write. The reset API applies the same rule to the id. A missing session id in the chat API still starts a new conversation.
- [ ] **8c** Session ids already kept in browsers keep working; one that breaks the rule is replaced by a new one.
