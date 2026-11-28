# Signoff: home-guest-redesign

Generated: 2026-11-28
Branch: feature/home-guest-redesign

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | The only unticked task is the reviewer-gate run, which Gates 5 and 6 satisfy. |
| 2 Spec conformance | ✅ | Files match design.md Impacted Files. No hallucinated imports. `testDatabaseConnection` is no longer imported by `app/page.tsx` and still exists in `app/actions.ts` and `app/app-demo/page.tsx`. |
| 3 Acceptance criteria | ✅ | See below. No tests skipped or deleted. The signed-in block is untouched. |
| 4 Safety & hygiene | ✅ | No user-data actions added, no secrets, no console.log, no new env vars. |
| 5 Jest | ✅ | 80 suites and 701 tests passed. |
| 6 tsc and build | ✅ | `tsc --noEmit` exit 0. `npm run build` exit 0. |

## Acceptance Criteria
- [x] One h1, no global Navigation for guests, one "Main" nav — `app/page.tsx:15`, `GuestHome.tsx:~100,~125`
- [x] All Sign in and Get started links go to `/login`; the nav logo goes to `/` — `GuestHome.tsx` (nav, hero, CTA band, footer)
- [x] Hero subcopy; the interview sentence only when `interview.enabled` — `GuestHome.tsx:~137`, `guestFeatures.ts:14`
- [x] Preview `role="img"` figure labelled "Preview of the Topics page", with sample text and no interactive children — `GuestHome.tsx:~58`
- [x] Features h2 and h3 cards in a `ul`, with `aria-hidden` icons — `GuestHome.tsx:~170-200`
- [x] Flag gating, and "Private by default" always shown — `guestFeatures.ts:19-68`
- [x] Copy matches design.md: no image, enterprise, deadline or assistant claims — `guestFeatures.ts`
- [x] CTA band — `GuestHome.tsx:~205`
- [x] Footer with logo and links — `GuestHome.tsx:~220`
- [x] No `bg-gradient`, `bg-clip-text`, `text-transparent`, `text-slate-500`, "Connected" pill, "Demo" link or assistant wording in `GuestHome.tsx`. The only `slate-500` is `hover:border-slate-500`, which is a border, not text.
- [x] `min-h-11` on all links; `flex-col lg:flex-row`; grid `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`
- [x] Signed-in experience unchanged. The authenticated branch is identical apart from the footer showing only Tasks, Topics, Friends and Shared.
- [x] `app/page.tsx` no longer has the features array, the old guest hero, the old CTA, the DB pill or `text-slate-500`.
- [x] tsc, Jest and build pass.

Specific checks:
- **Mockup fidelity:** nav, two-column hero with preview, 6-card grid, CTA band and footer are all present, and the copy matches the mockup's headings. The only deviations are the accepted ones (solid indigo, solid accent h1 line) plus the flag-driven copy changes recorded in design.md.
- **Gradient conflict:** accepted. The remaining gradient wordmark at `app/page.tsx:43` is in the signed-in footer, which is out of scope and unchanged. The guest page has none. The task's "no gradient in app/page.tsx" grep was meant for the guest page.
- **Loading and SEO:** `status !== "authenticated"` renders the guest page, so the loading state and SSR show guest content. `app/layout.tsx` is untouched.

## Known issues
- Visual fidelity, contrast, mono-theme rendering and real 44px or responsive reflow are asserted only by class names in jsdom (test.md Notes). They were not checked in a browser.
- The pre-existing gradient wordmark in the signed-in footer (`app/page.tsx:43`) is left intentionally. It is a possible follow-up for mono themes.
- "Get started" cannot deep-link to create-account, because the login page toggles register mode in-page. This was recorded in design.md as a follow-up.
