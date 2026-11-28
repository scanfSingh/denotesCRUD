# Test Plan: home-guest-redesign

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | One h1, no global nav for guests | `getAllByRole("heading",{level:1})` has length 1 with name "Your notes, organised and connected."; with `Navigation` mocked to render `<div data-testid="global-nav"/>`, it is absent for guest and present when authenticated; exactly one `navigation` named "Main" | `app/__tests__/home-page.test.tsx` | next-auth `useSession`, `FeatureFlagsProvider`, `@/app/actions`, `Navigation` |
| 2 | Links go to existing routes | every link named /sign in/i and /get started/i has `href="/login"`; at least 3 get-started links (nav, hero, CTA; footer = 4); no `href` matching `/register|signup|app-demo/` anywhere | `app/components/home/__tests__/GuestHome.test.tsx` | `useFeatureFlags` |
| 3 | Hero subcopy flag-conditional | with `interview.enabled` true the text includes "see exactly what to revise next"; false -> it does not, but "share with friends." remains | `GuestHome.test.tsx` | `useFeatureFlags` |
| 4 | Preview figure labelled and sample-only | `getByRole("img",{name:"Preview of the Topics page"})` exists; it contains no link/button/textbox; contains "Caching strategies" | `GuestHome.test.tsx` | none |
| 5 | Features section structure | h2 "Everything for learning in one place"; six h3 with all flags on in the specified order; every card SVG has `aria-hidden="true"`; cards are `listitem`s | `GuestHome.test.tsx` | `useFeatureFlags` |
| 6 | Gating | `interview.enabled=false` -> no "Mock interviews" heading; `topics.enabled=false` -> no Topics/Linked cards; `notes.tasks=false` -> no Tasks; `topics.sharing=false` -> no Share; "Private by default" always present | `guestFeatures.test.ts` | none (pure) |
| 7 | Copy accuracy | Tasks text mentions "friends" and drops the assign clause when `social.friends` off; Mock card mentions scores/learning plan only when both flags on; no card text matches /enterprise|images|deadline|assistant/i | `guestFeatures.test.ts` | none |
| 8 | CTA band | `getByRole("heading",{name:"Ready to bring your notes together?"})`; text "Create a free account in under a minute."; Get started link in that section -> `/login` (`within(region)`) | `GuestHome.test.tsx` | `useFeatureFlags` |
| 9 | Footer | `contentinfo` contains a decorative logo svg (`aria-hidden`), text "denotes", `navigation` "Footer" with Sign in and Get started links | `GuestHome.test.tsx` | `useFeatureFlags` |
| 10 | No gradients / slate-500 / pill / demo / assistant | `container.innerHTML` has none of `bg-gradient`, `bg-clip-text`, `text-transparent`, `text-slate-500`; no text "Connected", "Connection failed", link "Demo", /assistant/i | `GuestHome.test.tsx` and `home-page.test.tsx` | none |
| 11 | Tap targets and responsive classes | all links in the guest page have class `min-h-11`; feature list has `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`; hero container has `flex-col` and `lg:flex-row` (class-string assertions) | `GuestHome.test.tsx` | none |
| 12 | Signed-in unchanged | the whole existing "Home page (signed in)" describe block passes unmodified; signed-in footer has Tasks/Topics/Friends/Shared links and no Sign in link | `app/__tests__/home-page.test.tsx` | existing |
| 13 | Old guest code removed | `testDatabaseConnection` not called on render (guest or signed-in) | `app/__tests__/home-page.test.tsx` | `@/app/actions` mock |
| 14 | tsc, jest, build | run in CI/reviewer gate | n/a | n/a |

### Selectors in `app/__tests__/home-page.test.tsx` (guest block) that change
| Old | Replacement |
| --- | --- |
| `await waitFor(() => screen.getByText("Connected"))` (used in 4 tests) | remove; render is synchronous, no pill |
| `getByRole("img",{name:"denotes"})` with `width="72"` (hero logo) | removed; nav logo is a wordmark (`aria-hidden` svg) -> assert `getByRole("link",{name:"denotes"})` href "/" |
| `container.querySelector("footer svg")` aria-hidden | kept (footer logo still has wordmark, svg `aria-hidden`) |
| `getByText(/build your personal knowledge base/i)` | `getByText(/write topics, link related ideas/i)` |
| `getByRole("heading",{name:/one workspace for notes/i})` | `getByRole("heading",{name:"Everything for learning in one place"})` |
| `getByRole("heading",{name:"Task Management"})` | `getByRole("heading",{name:"Tasks"})` (needs `notes.tasks` flag in mock) |
| `container.querySelectorAll("div.w-12.h-12")` accent test | removed/replaced by criterion 5 (aria-hidden icons) |
| `getAllByRole("link",{name:/get started/i})` `>= 2` | now 4 links, all `/login`; "Start for free" and "No credit card required" gone |
| `queryByText(/ai assistant/i)` etc. | kept |
| mock `ragChat` + `allFlagsOn()` | add `social.friends`, `topics.sharing`, `notes.richTextEditor`, `interview: {enabled:true, progressTracking:true, learningPlan:true}` for the guest block; `interviewFlags` var already exists |
| Navigation mock (`() => null`) | change to render `data-testid="global-nav"` so criterion 1 is testable |
Tests "renders no blog section or link" and "shows no interview progress widget..." stay as they are (minus the "Connected" wait).

## Notes
- Visual fidelity to the mockup, contrast, mono-theme appearance, and actual 44px/responsive reflow cannot be verified in jsdom; criteria 11 only asserts class names. The reviewer should record these as explicit gaps unless checked in a browser.
- "Hero stacks on phone" and "grid 3 -> 2 -> 1" are asserted by class presence only.
- The login page toggle for register mode is not covered (out of scope, unchanged).
- Developer note: `app/page.tsx` still contains the signed-in footer wordmark gradient (`bg-gradient-to-r ... bg-clip-text text-transparent`), kept verbatim because the signed-in footer must remain unchanged (proposal non-goal). The gradient-free criterion applies to the guest page (`GuestHome.tsx`, asserted by tests on rendered guest output).
- Developer note: `GuestHome.test.tsx` mocks `FeatureFlagsProvider` under both the `@/app/...` and relative specifiers because `GuestHome` imports it relatively.
