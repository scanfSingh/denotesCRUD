# Proposal: feature-announcements

## Problem Statement
Denotes ships features regularly (daily practice, job match, friend invites) but has no way to tell users. New work goes unnoticed, and the owner has no channel other than ad-hoc emails. We need a "What's new" system: an in-app bell with unread count, an admin tool to author and publish announcements, and an optional opt-out-able email.

## Goals
- Signed-in users see a bell in the top Navigation with an unread badge and a "What's new" panel listing published announcements.
- Read state is a single per-user timestamp (`announcementsLastReadAt`); unread = `publishedAt > lastReadAt`.
- Users can opt out of feature emails from the panel footer and from a one-click unsubscribe link in the email.
- Admins author, save as draft, publish, and unpublish announcements at `/admin/announcements`, and see email status and read percentage.
- Publishing can email opted-in, verified users, each announcement at most once per user, safe on retries and double clicks, never throwing when email is not configured.
- Everything is behind flags `announcements.enabled`, `announcements.email`, `navigation.announcements`.

## Non-Goals
- No AI calls (no generated summaries or translations).
- No per-announcement read tracking, per-item dismiss, or per-item unread (only "mark all read" / click-through advance the timestamp).
- No scheduling of future publish times, targeting or segmentation, rich text or images in announcements, editing a published announcement's text (unpublish, then edit as draft, then republish).
- No automatic seeding: the owner publishes the first announcement from admin.
- No changes to mock-interview internals (`lib/interview/*`, `app/interview-actions.ts`, `app/api/interview/*`, `app/mock-interview/*`).
- No push notifications, no pagination beyond the newest 20 in the panel.

## Acceptance Criteria
- [ ] A signed-in user sees a bell button in Navigation (44px target) with `aria-label` "What's new, N unread"; with N = 0 the badge is hidden; N > 9 shows "9+". Signed-out users, or any of the three flags off, see no bell.
- [ ] Clicking the bell opens a "What's new" panel (dropdown on desktop, full-width sheet on mobile); Escape and outside click close it and return focus to the bell; focus moves into the panel on open.
- [ ] The panel lists up to 20 published announcements newest first; each shows a label chip (New/Improved/Fix), a short date, title, summary, and, when a link is set, a link labelled with the admin's link text or "Try it" by default; unread items show a dot (with visually hidden "Unread" text).
- [ ] Opening the panel does not change unread state. "Mark all as read" sets `announcementsLastReadAt` to now and the badge goes to hidden; clicking an item's link also marks read.
- [ ] Panel footer has a checkbox "Email me about new features", default checked, persisted per user as `featureEmails` (absent = on); toggling it persists and reverts with an error message if the action fails.
- [ ] `/admin/announcements` is reachable only by admins (server action checks `isCurrentUserAdmin()` on every call; the layout alone is not relied on) and appears in AdminSidebar.
- [ ] The form validates Title (required, <= 80), Summary (required, <= 280), Link (optional; must start with a single "/" and not "//", no scheme, no backslash, no control characters), Label (New/Improved/Fix) on the server, with the same messages shown inline.
- [ ] "Publish" and "Save draft" create the announcement as `published` or `draft`; a draft can be published later; a published announcement can be unpublished (disappears from users' panels and unread counts).
- [ ] The "Also email users who allow feature emails" checkbox shows the recipient count (verified email, `featureEmails !== false`), and is disabled with an explanation when `announcements.email` is off or email is not configured.
- [ ] The admin table shows title, date, status, email status ("Sent N", "In-app only", "Email skipped: not configured", "Queued", "Partial N of M" while pending) and read % (users with lastReadAt >= publishedAt / total users).
- [ ] Emails have subject "New on denotes: <title>", contain label chip, title, first-name greeting, summary, a CTA to the absolute URL of the link (or home), a one-click feature-email unsubscribe link, and `List-Unsubscribe` / `List-Unsubscribe-Post` headers; all admin-authored text is HTML-escaped.
- [ ] Each announcement emails each user at most once: a unique `(announcementId, userId)` send-log row is claimed before sending; re-running the sender, double-clicking Publish, or concurrent runs never send twice; a failed send releases the claim so a later run retries.
- [ ] If email is not configured, publishing succeeds, no email is attempted, and email status reads "Email skipped: not configured"; no code path throws to the caller.
- [ ] `GET /api/announcements/unsubscribe?t=<token>` with a valid signed token sets `featureEmails: false` and renders a confirmation; invalid or missing token returns 400 with no change; the token is scoped so a daily-practice unsubscribe token cannot be replayed here.
- [ ] Sending runs from a CRON_SECRET-authorised cron route in bounded batches with a per-run cap; the cron returns 401 without a valid secret.
- [ ] Flags are added to `lib/featureFlags.ts`, `lib/admin/flagMeta.ts`, `FEATURE_FLAGS.md`; indexes to `lib/db/indexes.ts`; names-only entry in `PRODUCTION_CHECKLIST.md`.
- [ ] Every export of the new "use server" file is an async function; app/admin additions pass the mono-safe static scan (`app/admin/__tests__/monoSafe.test.ts`).
- [ ] Existing Navigation tests still pass unchanged and are extended for the bell.

## Background
- Navigation (`app/components/Navigation.tsx`) is a client component using `useSession`, `useFeatureFlags()` and `navFlags = featureFlags.navigation`; it checks admin via `isCurrentUserAdmin` from `app/actions.ts`. It has a profile dropdown with hover/outside-click handling and a mobile menu (`aria-label="Toggle menu"`).
- Admin lives under `app/admin` (layout gates on `isCurrentUserAdmin`, but each action must re-check). Sidebar is `app/admin/components/AdminSidebar.tsx` (a div with role=navigation; mono theme forbids `<nav>`). `app/admin/__tests__/monoSafe.test.ts` statically scans the tree for forbidden classes and `console.`.
- Practice reminder email is the model: `lib/dailyPractice/reminders.ts` (claim row, batch send, cap, release on failure), `lib/dailyPractice/reminderEmail.ts` (List-Unsubscribe headers), `lib/dailyPractice/unsubscribeToken.ts` (HMAC token, fails closed without secret), `app/api/practice/unsubscribe/route.ts`, `app/api/cron/practice-reminders/route.ts` (CRON_SECRET with timing-safe compare), `vercel.json` has one cron.
- `lib/email.ts` exposes `sendEmail({to, subject, html, text, headers})`, `isEmailConfigured()`.
- Per-user prefs live as fields on `users` (e.g. `dailyPracticeReminders`).
