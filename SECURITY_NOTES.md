# Security notes: user-authored HTML

## Policy
- Topic descriptions are Tiptap HTML. They are sanitised with `sanitizeHtml` (`lib/security/sanitizeHtml.ts`, built on `sanitize-html`, allowlist based, idempotent, no DOM needed) at **render time** (always, covers existing stored data) and at **write time** in `createTopic` / `updateTopic`.
- Rendering goes through `app/components/SafeHtml.tsx`. It and the static JSON-LD script in `app/layout.tsx` are the only raw-HTML sinks allowed.
- Allowed: headings 1-3, paragraphs, lists, bold/italic/underline/strike, code and code blocks (`language-*` class), blockquote, hr, br, links, images, `text-align` styles. Link and image classes are limited to the editor's own Tailwind classes.
- URL schemes: `http`, `https`, `mailto` and relative on links; `http`, `https` and relative on images, plus embedded base64 raster images (`data:image/png|jpeg|gif|webp;base64,...`) on `img src` only. `data:image/svg+xml` and every other `data:` URL are removed. Every link gets `rel="noopener noreferrer"`; `target` survives only as `_blank`.
- `sanitizeUrl` (http/https/relative only) gates RAG chat source links.
- `lib/email.ts` escapes every user-controlled value with `escapeHtml` (`lib/security/escapeHtml.ts`).
- The invite email (`sendInviteEmail`) escapes the inviter name and URL, takes no custom message and never contains the invited address. See INVITES_SETUP.md.
- Notes, summaries, transcripts, task text, interview feedback and RAG answers render as React text nodes; `stripHtml` output (`lib/home/summary.ts`) is text only.

## Guard test
`lib/security/__tests__/noRawHtmlSinks.test.ts` fails when `dangerouslySetInnerHTML`, `innerHTML =`, `outerHTML`, `insertAdjacentHTML` or `document.write` appears in non-test source under `app/` or `lib/` outside the allowlist. Add new HTML rendering through `SafeHtml`, not by extending the allowlist.

## Decisions
- No feature flag: this is a security fix and must not be switchable off.
- No data migration: stored descriptions are sanitised on render.
- Jest: `sanitize-html` depends on ESM-only `htmlparser2`; `jest.config.ts` lets those nested packages through the transform.

## Follow-up (not done)
Content-Security-Policy. A safe policy needs per-request nonces (Next.js inline hydration scripts, the JSON-LD script), and testing against Vercel Analytics, Google OAuth and the kokoro worker/WASM. Start with `Content-Security-Policy-Report-Only`; `X-Content-Type-Options: nosniff` and `Referrer-Policy` could ship in the same change.

## Auth secret

- `lib/security/authSecret.ts` is the only place that reads `AUTH_SECRET` / `NEXTAUTH_SECRET` (`AUTH_SECRET` first, as next-auth does).
- In production a missing, old-default or placeholder secret fails the auth request (resolved lazily, never at import or `next build`). A secret under 32 characters warns once. The secret value is never logged or echoed.
- Outside production a development-only fallback is used with one loud warning. Invite tokens never use it (`getInviteSecret` throws instead).
- Generate with `openssl rand -base64 32`; set for Production and Preview in Vercel. Setup steps are in QUICK_START.md.

## Admin by email

- `ADMIN_EMAIL` (one address or a comma list) is parsed by `lib/admin/adminEmails.ts`: trimmed, lowercased, entries without `@` dropped. There is **no default address**; unset or empty means nobody is an admin by email.
- Matching is case-insensitive (stored emails are not normalised). The env is read on every call.
- An env admin must have `emailVerified: true`. An unverified account with the admin address is not admin, is not shown as an env admin, and does not count in the last-admin check.
- Database admins (`isAdmin: true`) are unaffected, even if unverified.
- Bootstrap steps are in QUICK_START.md ("Admin access").
- No feature flag: this is a security fix and must not be switchable off.

### Follow-up (not done)
- Credentials login does not check `emailVerified` in general: an unverified credentials account can still sign in.
- Google-sign-in squatter case: an unverified credentials account registered with the admin address becomes admin when the real owner later signs in with Google (the account is marked verified), and the squatter's password still works.
