# Rejection: launch-safety

Gates 1, 2, 3, 4 and tsc passed on review. Gate 5 failed. Gate 6 (build) was skipped because an earlier gate failed.

## Gate 5 - Jest: FAIL
`npx jest --forceExit`: 1 suite failed, 194 passed. 2198 tests passed.

```
FAIL app/__tests__/action-error-logging.test.ts
  Test suite failed to run
    ReferenceError: Request is not defined
      at Object.Request (node_modules/next/src/server/web/spec-extension/request.ts:14:34)
      at Object.<anonymous> (node_modules/next/server.js:2:16)
      at Object.<anonymous> (lib/aiLimits/guard.ts:31:17)
      at Object.<anonymous> (app/interview-actions.ts:34:16)
      at Object.<anonymous> (app/__tests__/action-error-logging.test.ts:99:27)
```

Cause: `lib/aiLimits/guard.ts` imports `NextResponse` from `next/server` at the top (line 1). `app/interview-actions.ts` imports the guard, so every jsdom test that loads `interview-actions` without mocking the guard now fails at import time because `Request` does not exist in jsdom. `app/__tests__/action-error-logging.test.ts` was not updated; the other action tests were.

Fix (either one):
1. In `app/__tests__/action-error-logging.test.ts`, add `jest.mock("@/lib/aiLimits/guard", ...)` as the other updated action tests do. Keep a real `AiLimitError` stub, `enforceAiLimit` resolving, and `aiLimitActionResult`.
2. Or make `guard.ts` not load `next/server` at import time. For example, move `aiLimitResponse` into a separate module (`lib/aiLimits/response.ts`) used only by route handlers, so server-action modules do not pull in `next/server`. This is preferable because it also protects any future test that imports an action module. If you do this, update the imports in the routes and `guard.test.ts`.

Then rerun the full `npx jest --forceExit` until it is green, then `npx tsc --noEmit` and `npm run build`.

## Other notes (not failures)
- `git status` was clean when I finished (the work is committed as f95ea05 on the branch), although it showed modified files when I started.
