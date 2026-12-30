# Design: privacy-and-deletion

Texts, layout, states and focus are in `ux.md`; criteria (numbers in brackets) are in `proposal.md`.

## Approach
**Deletion** is a mark on the user record plus one table of steps. The mark (`users.deletingAt`) closes the account: the session check, every sign-in path and every place that shows or emails the person read it. The steps then remove the data. They keep no progress: every run starts from the first step, and each step is harmless to repeat. A small record in `accountDeletions` lets the existing daily job finish a stopped run, retry the search index and do one late sweep.

**The privacy page** is one function, `getPublishedPrivacy()`, which returns the owner's three values or null. The page, the links, the sitemap and the admin form all use it.

**Rejected**
- *A session collection or token version:* a second store to keep in step. A session is valid when its user exists and is not marked; one read answers that.
- *A step-by-step progress log:* more states to test, and the late sweep repeats every step anyway.
- *A database transaction:* it cannot cover the search index or work already running, and large accounts exceed its time limit.
- *Deleting everything in a background job:* it would need the scheduler, which is optional.

No new dependency, required environment variable, cron or migration.

## Deletion: states and data
```ts
// users (all optional)
deletingAt?: Date;
deletionCheckedAt?: Date;  // the last-admin check after the mark has passed
deletionCode?: { hash: string; expiresAt: Date; attempts: number };

// accountDeletions, one per deletion
interface AccountDeletionDoc {
  _id: ObjectId;            // the old user id
  startedAt: Date;
  lastTriedAt: Date;
  accountRemovedAt?: Date;  // set once the user record is gone
  outsidePending?: true;    // the search index could not be cleaned
}
```

| State | Stored | Leaves by |
|---|---|---|
| Active | user without `deletingAt` | a confirmed request |
| Marked | user with `deletingAt`, no `deletionCheckedAt` | last-admin re-check: passes, `deletionCheckedAt` is set and the record is created; fails, the mark is removed |
| Deleting | marked user and record | all database steps succeed, then the user record is deleted |
| Removed | record with `accountRemovedAt` | the daily job, at least 15 minutes later: all steps and the search index succeed, then the record is deleted |

```ts
// lib/account/deletion.ts (server only). `now` is injected everywhere: now: () => Date = () => new Date()
export const LATE_SWEEP_MS = 15 * 60_000;
export type RunStatus = "done" | "pending" | "unfinished" | "last-admin";
/** Starts or resumes. Never throws. "done" also when there is nothing to do. */
export function continueDeletion(userId: ObjectId, now?): Promise<RunStatus>;
/** For the daily job. Never throws. */
export function runPendingDeletions(opts?: { now?; budgetMs?: number }): Promise<void>;
```
`continueDeletion`:
1. Read the user and the record. Neither: "done". A user that is not marked is in use: return "last-admin" and touch nothing, whatever a record says.
2. User without `deletionCheckedAt`: re-check the last admin. One conditional update either sets `deletionCheckedAt` or, when the user is an admin and no other remains, unsets `deletingAt` ("last-admin"). It applies only while neither has happened, so two runs cannot decide differently and an account is never reopened after its removal began. Then create the record (`$setOnInsert`).
3. Set `lastTriedAt` and run every step of the table in order. An error stops the run: "unfinished".
4. Delete the user record with `{ _id, deletingAt: { $exists: true } }` and set `accountRemovedAt` if it is missing.
5. Clean the search index. A failure sets `outsidePending` and returns "pending". This comes after step 4, so a slow outside store never keeps the address blocked (16).
6. If `accountRemovedAt` was already at least `LATE_SWEEP_MS` ago when the run began, delete the record. Return "done".

A crash between any two steps leaves a state the next run handles. Two runs at once are harmless. Later runs know only the old id, so they never touch a new account with the same address (17). The invite step that needs the address is skipped once the user record is gone; by then it has succeeded.

`runPendingDeletions` takes up to 20 marked users and 20 records that have no `accountRemovedAt` or one old enough, least recently tried first. It starts no new one after 20 seconds.

**Daily job.** `GET /api/cron/practice-reminders` awaits `runPendingDeletions()` directly after its authorisation check, before its own flag and email checks, so it runs whatever any flag says (15). The reply is unchanged. The route gets `maxDuration = 60`.

**Resume without the job.** After a correct password, after Google sign-in, or on a sign-up for a marked address: `after(() => continueDeletion(id))` (`lib/account/resume.ts`).

### The table
```ts
// lib/account/dataMap.ts
export interface StepContext { db: Db; oid: ObjectId; sid: string; email: string | null } // email: null once the user record is gone
type StepFilter = (c: StepContext) => Document | null | Promise<Document | null>;         // null = skip
export type DataStep =
  | { collection: string; action: "delete"; filter: StepFilter }
  | { collection: string; action: "update"; filter: StepFilter; update: Document | ((c: StepContext) => Document) };
export const DATA_STEPS: DataStep[];              // the rows of "Data inventory", in the order below
export const KEPT: Record<string, string>;        // auth_rate_limits, ai_spend, settings: reason
export const ENGINE: string[];                    // users, accountDeletions
```
The engine runs `deleteMany` or `updateMany` and nothing else. `stepContext` refuses anything but a complete user id, and `runStep` refuses a filter that is empty or has a branch without the user's id (or, for invites, the address hash; for old families, their ids). Order: `reportCards`, own `invites`, `sharedTopics` (both), `friendRequests`, then tasks (delete before unassign), other people's invites, all other rows. Report card, invites, shares and friends go first because others can see them. Reads also check the mark (below), so a run that stops at once already hides the card, links, friends and topics. A name in a pending request, a task or someone's own share list goes when the run resumes.

**Guard test** (`dataMap.guard.test.ts`): reads the source of `app/`, `lib/` and `backend/src/main` and collects every collection name: string literals in `.collection("x")` and `getCollection("x")`, and constants passed to them. Each must be in `DATA_STEPS`, `KEPT` or `ENGINE`. A call with a name it cannot resolve must be on a short list in the test (`lib/db/indexes.ts`, `lib/export/data.ts`, `lib/account/dataMap.ts`), so a new one fails until someone looks. It also checks that `APP_INDEXES` names are covered.

## Session check
```ts
// lib/account/marker.ts: imports only the Mongo client and the logger, so lib/auth.ts can use it
export const NOT_DELETING = { deletingAt: { $exists: false } };
export function isDeleting(user: Document | null | undefined): boolean;
/** False when the user is missing or marked. True when the database cannot answer. One read per request. */
export function isSessionUserActive(userId: unknown): Promise<boolean>;
/** Marked account with this address in any letter case, or null. */
export function findDeletingByEmail(db: Db, email: string): Promise<Document | null>;
/** False when the address belongs to a marked account. True on a database error. */
export function mayNotify(to: string): Promise<boolean>;
```
`callbacks.jwt` in `lib/auth.ts`: at sign-in (`user` is set) as today; otherwise return `null` when `isSessionUserActive(token.id)` is false. Both NextAuth instances use the same config, so this covers `getCurrentUserId`, every direct `auth()` call in the API routes, reports, exports and invite page, and `/api/auth/session`.
- **It must not throw:** NextAuth clears the cookie on a throw. A database error, or no answer within 3 seconds, counts as active and is logged without details (13).
- **Per request:** a `WeakMap` keyed by the object `await headers()` returns, which Next keeps for the whole request. If `headers()` is not available, it reads without caching. React's `cache` is not used because it does not cover route handlers.
- An id that is missing or not 24 hex characters counts as signed out.
- **Browser:** `useSession` gets no session on its next check (page load or window focus), so `ProtectedRoute` goes to `/login`. Until then, actions already answer as signed out.

## Entry points without a session
| Entry point | While the account is marked |
|---|---|
| Password sign-in (`authorize`) | After a correct password: throw `AccountDeletingError` (`code = "account_deleting"`) and resume. A wrong password: as today |
| Google sign-in | Before any write: return `"/login?error=account-deleting"` and resume |
| `registerUser` | Same steps and same reply as any other sign-up (the inbox screen), but the one email is the "still being deleted" notice. Nothing is stored. Resume. The existing sign-up mail limits apply |
| `resendVerificationEmail`, `requestPasswordReset` | The existing neutral reply; nothing stored or sent |
| `resetPassword` | "Invalid or expired reset token", also when the account no longer exists |
| verify-email route | Redirect to `/login?error=account-deleting`; nothing written |
| Unsubscribe routes | No change: they update an existing record and never create one |

Google sign-in and sign-up look at the record with the exact address first. Only when there is none does a marked account in another letter case (`findDeletingByEmail`) count, so another spelling cannot create an account early and a different active account is not blocked. Sign-up runs both lookups for every request, so each request does the same work. The other entry points never create an account and look up the exact address, as today.

**What others can still reach (12)**, all by adding `NOT_DELETING` or a check of the mark:
- `getActiveReportCardBySlug`: also reads the owner by `userId`; null when missing or marked. The page and the image are never cached, so both stop at once. The print page needs a session.
- `getInviteLanding`: "not valid". `createPendingFriendRequest`: "user_not_found", which also covers redeeming a link.
- `createEmailInvite` to a marked address: the existing generic error, before any write or email.
- `getFriends`, `searchUsers`, `getSharedTopics` (sharer) and `shareTopics` (recipient): leave the person out or answer as for an unknown user.
- Announcement recipients (`RECIPIENT_FILTER`) and reminder candidates: left out before anything is claimed.
- `sendTopicSharedEmail`, `sendFriendRequestEmail`, `sendTaskAssignedEmail`, `sendPracticeReminderEmail`, `sendAnnouncementEmail`: `mayNotify` first. This also covers the Java service, which returns an address for Next to send to.

**Requests already running** end within 60 seconds and can write again. The late sweep removes this.

## Confirming a deletion
```ts
// lib/account/types.ts (client-safe)
export type DeletionInfo =
  | { status: "off" | "signed-out" | "error" }
  | { status: "ready"; proof: "password" | "code"; email: string; emailAvailable: boolean;
      tasksAssignedToOthers: number; lastAdmin: boolean };
export type SendCodeResult = { status: "sent" | "off" | "signed-out" | "not-configured" | "failed" | "limited" };
export type DeletionError =
  | "word" | "password-empty" | "password-wrong" | "password-limited"
  | "code-empty" | "code-none" | "code-wrong" | "code-expired" | "code-tries"
  | "last-admin" | "off" | "failed";
export type DeleteAccountResult =
  | { status: "done" | "pending" | "unfinished" }
  | { status: "signed-out" }
  | { status: "refused"; errors: DeletionError[] };   // nothing was changed

// app/account-actions.ts ("use server")
export async function getMyDeletionInfo(): Promise<DeletionInfo>;
export async function sendMyDeletionCode(): Promise<SendCodeResult>;
export async function deleteMyAccount(input: { word: string; password?: string; code?: string }): Promise<DeleteAccountResult>;
```
Server actions, like the rest of Profile; they run under the root layout's 60 seconds. Each checks the resolved flag `account.selfDeletion` first, then the session, and checks that its inputs are strings.

`deleteMyAccount`:
1. Read the user. Already marked (a double click): go to step 6.
2. `word.trim() !== "DELETE"` and an empty password or code are reported together.
3. Last admin: refuse.
4. Proof. With a stored password: limit, then `bcrypt.compare`. Without one: check the code. The server decides which; a password account cannot use a code.
5. Mark: `updateOne({ _id, ...NOT_DELETING }, { $set: { deletingAt }, $unset: { deletionCode: "" } })`. The code is used up here.
6. `continueDeletion`; "last-admin" becomes `refused`.

An error before step 5 is "failed"; after it, "unfinished". If the mark itself fails, the user is read again to tell which. `sendMyDeletionCode` answers "failed" for an account with a password and sends nothing. The client then signs out and opens `/account-deleted?state=<status>`.

**Task count:** creator is A (filter above) and `assignedTo: { $nin: [null, oid] }`.

**Code:** 6 digits from `crypto.randomInt`. Stored as `HMAC-SHA256(getAuthSecret(), "delete-code:v1:<sid>:<code>")` on the user record, valid 15 minutes, 5 tries. It is stored only after the email was accepted, so a failed send leaves an earlier code working. Checking first adds one to `attempts` in one `findOneAndUpdate` that requires an unexpired code with fewer than 5 attempts, then compares in constant time, so parallel guesses are counted. The email helper is `sendAccountDeletionCodeEmail` in `lib/email.ts`; the notice for sign-up is `sendDeletionInProgressEmail`.

**Limits,** through `consumeAuthLimit` (which refuses when it cannot count): password tries `account-delete:password:<hashKey(sid)>`, 5 in 15 minutes; code sends `account-delete:code:<hashKey(sid)>`, 3 in an hour. `isEmailConfigured()` is checked before a send is counted.

**Last admin:** `countOtherAdmins(users, exceptId)` in `lib/admin/adminCount.ts` holds the query now inside `setUserAdmin`, plus `NOT_DELETING`; both use it. It is checked before the proof and again after the mark. Two admins confirming at the same moment are both refused. `setUserAdmin` answers "User not found" for a marked account.

**Result page:** `app/account-deleted/page.tsx`, a server component; unknown state redirects to `/`. It uses only the state in the address and `Boolean(process.env.CRON_SECRET)`, which decides between "We'll try again automatically" and the other texts in `ux.md`. It shows no personal data and the root layout already makes it `noindex`.

**Logs:** user id, step number, collection and counts. No error text from the email or search provider is added.

## Privacy settings and "is it published"
```ts
// lib/privacy/settings.ts (server only); settings document _id "privacySettings"
export interface PrivacySettings { operatorName: string; contactEmail: string; cvRetention: string } // "" = missing
export type PrivacyField = keyof PrivacySettings;
export const PRIVACY_LIMITS = { operatorName: 100, contactEmail: 254, cvRetention: 200 };
export function validatePrivacySettings(input: unknown):
  { ok: true; value: PrivacySettings } | { ok: false; errors: Partial<Record<PrivacyField, "email" | "too-long" | "invalid">> };
export function missingPrivacyFields(s: PrivacySettings): PrivacyField[];
export function readPrivacySettings(): Promise<PrivacySettings>;           // throws on a database error
export function savePrivacySettings(value: PrivacySettings): Promise<void>; // clears the cache
/** The values when the flag is on and all three are set, else null. Never throws. */
export function getPublishedPrivacy(): Promise<PrivacySettings | null>;

// app/admin-privacy-actions.ts ("use server"); both check isCurrentUserAdmin()
export type PrivacyAdminView = { settings: PrivacySettings; missing: PrivacyField[]; flagOn: boolean; published: boolean };
export async function getPrivacyAdminData(): Promise<{ success: true; view: PrivacyAdminView } | { success: false; error: string }>;
export async function savePrivacySettingsAction(input: PrivacySettings): Promise<
  { success: true; view: PrivacyAdminView } | { success: false; error?: string; errors?: Partial<Record<PrivacyField, "email" | "too-long" | "invalid">> }>;
```
- Values are trimmed. Control characters are refused, except line breaks in `cvRetention`. The email goes through `parseSingleEmail`. One bad field saves nothing (20).
- `getPublishedPrivacy` reads the flag first; with the flag off it does not read the settings. Values are cached for 30 seconds per server instance, like the flags. A failed read gives null and is not cached (21).
- `app/layout.tsx` passes `privacyPublished` to `Providers`. `app/components/PrivacyLink.tsx` holds a context with default `false` and `<PrivacyLink className variant="footer" | "form" />`, which renders nothing when it is false. Every placement in `ux.md` section 5 is that one component.
- `app/privacy/page.tsx`: `notFound()` on null. `generateMetadata` uses `publicPageMetadata` when published, else a plain title. `app/sitemap.ts` adds `/privacy` when published.

## Privacy page facts
The page states only these. "Inventory" is the section below.

| Section | Statement | Source |
|---|---|---|
| Stored: account | name, email, password (only as a one-way hash) or Google account id and picture address, sign-up and last sign-in date, email choices | `users` row; `scheduleLastLogin` |
| Stored: your work | subjects, topics, notes, tasks, audio note text; no recordings | rows; `AudioRecorder` |
| Stored: friends | requests, shares, invites. For an invited address: a shortened form and a one-way code, removed 30 days after the invite expires | shared rows; `lib/invites/types.ts` |
| Stored: CV and interviews | CV text and file name, not the file; **a copy with each interview**; questions, answers, scores, plan, job match summary, public card if shared | `userResumes`, `interviewSessions`, `jobMatches`, `reportCards` |
| Stored: usage | daily AI request counts; first time of four events; security counters with one-way codes of address and IP, up to about an hour | `ai_usage`, `analyticsEvents`, `auth_rate_limits` |
| AI | Gemini, Groq as fallback, OpenAI for voice notes when that is on: contents as listed | "Outside services" |
| Speech | browser dictation may send audio to the browser's maker; the interviewer voice is downloaded from Hugging Face and jsDelivr | `AudioRecorder`, `kokoroWorker.ts` |
| Email | Resend, or Gmail: address and message | `lib/email.ts` |
| Hosting and analytics | Vercel; its analytics on every page gets the page address, referring page, approximate location, browser and device. If the extra service is on: Amazon Web Services | `app/layout.tsx`, `lib/javaApi/config.ts` |
| Database and search | a MongoDB database holds the data above; Upstash holds notes and topics and gets chat questions | inventory |
| Sign-in | Google, only for people who use it | `lib/auth.ts` |
| Cookies and storage | the browser table | inventory |
| What admins see | name, email, sign-in method, verified or not, sign-up and last sign-in date, admin role, numbers of topics, notes and tasks. Admin pages show no content; whoever runs the database can read what is in it | `getAllUsersForAdmin`, `UsersTable` |
| Download, remove, delete | texts in `ux.md`; removal in Profile only if `canRemoveCvInProfile(flags)`, deletion only if `account.selfDeletion` is on | `lib/privacy/cvRemoval.ts` |

Name services as used "when switched on" where a flag or key decides it. No statement about how long providers keep data.

## Public text corrections (part 3)
```ts
// lib/privacy/cvRemoval.ts (client-safe)
/** Delete CV in Profile needs the stored flags and the built-in ones. */
export function canRemoveCvInProfile(flags: FeatureFlags): boolean;
export type CvRemovalWay = "profile" | "account" | "privacy-page" | null;
export function cvRemovalWay(flags: FeatureFlags, privacyPublished: boolean): CvRemovalWay;
```
| Where | Today | Correction |
|---|---|---|
| Mock interview FAQ and its structured data (`landingContent.ts`) | no copy mentioned; only the interview questions named | `ux.md` section 7. `getLandingContent(flags, way)`: `app/mock-interview/layout.tsx` works out the way once and gives it to both, so they cannot differ |
| Guest home FAQ `cv-privacy` (`guestFeatures.ts`), CV flag off and interviews on | names a way to remove the copy that Profile does not show | Without that way: "Past mock interviews keep their own copy of the text." only |
| Both FAQs, "only the text" | the file name is stored too | "We store the text extracted from your CV and the file name, not the file." |
| Both FAQs, use of the text | "to write your interview questions" | "to write your interview questions and feedback", where interviews are on |
| Profile, "Your data" (`DownloadDataSection.tsx`) | does not say what is missing | Add: "It doesn't include friends, shares, invites, settings or sign-in dates." |
| Checked, correct | CV dialog and CV card in Profile, webcam answer, job match "summary only", chat introduction, knowledge base texts | none |

## Role and skills (part 4)
```ts
// lib/interview/setupPrefill.ts
export const MAX_ROLE_CHARS = 100;
export const MAX_SKILLS_CHARS = 600;
export const ROLE_TOO_LONG = "ROLE_TOO_LONG";
export const SKILLS_TOO_LONG = "SKILLS_TOO_LONG";
// lib/interview/messages.ts, MESSAGES: roleTooLong, skillsTooLong (texts in ux.md, built from the constants)
```
- Both sides count `value.trim().length`; skills are the whole entry, before splitting.
- `POST /api/interview/start`: directly after the missing-role check, 400 `{ error, code }`, before the CV is read. CV topics used as skills are added later and never checked.
- Page: `skillsError` like `roleError`; both codes go to their field. The suggestion takes the newest row with `roleGiven` whose trimmed role fits.
- A job-match link holds at most 80 characters of role and 502 of skills (12 of 40, joined with ", "). A test ties these numbers together. No other button reuses a role or skills.

## Data inventory

Taken from the code that writes each field. In the tables, **A** is the person deleting the account and **B** is anyone else.

- `sid` is A's session user id: a 24-character lower-case hex string.
- `oid` is `new ObjectId(sid)`. The two forms never match each other in a query, so each row gives the one that is stored.
- "Own" means the record is only about A. "Embedded" means A appears in a record that B also uses.
- Every filter uses A's id, with one exception: invites that other people addressed to A are found by the keyed hash of the address read from A's own record. These steps are skipped while another open account has the same address in another letter case.
- The table that runs is `lib/account/dataMap.ts`; this section explains it. When the two differ, a test fails (see "Guard test").

### Database: A's own records

| Collection | Matching query | What it holds | Written by | Decision and reason |
|---|---|---|---|---|
| `users` | `{ _id: oid }` | `email`, `name`, `password` (bcrypt hash), `image`, `provider`, `providerId`, `emailVerified`, `emailVerifiedAt`, `verificationToken`, `verificationTokenExpiry`, `pendingInviteHash`, `isAdmin`, `createdAt`, `updatedAt`, `lastLoginAt`, `announcementsLastReadAt`, `featureEmails`, `dailyPracticeReminders`; new: `deletingAt`, `deletionCode` | `app/actions.ts`, `lib/auth.ts`, verify-email route, announcement and daily practice stores | **Delete, after every other database step.** It blocks sign-in while the rest is removed |
| `passwordResets` | `{ userId: oid }` | reset requests: token, expiry, `used`, `usedAt` | `requestPasswordReset` | **Delete** |
| `subjects` | `{ userId: oid }` | title, description, colour, `source: "cv"` | `app/actions.ts`, `lib/jobReady/cvTopicStore.ts`, Java | **Delete** |
| `topics` | `{ userId: oid }` | title, description (also CV study notes and interview feedback blocks), `linkedTopics`, `parentTopicId`, `subjectId`, `cvKey`, content hashes | same, and `lib/jobReady/feedbackStore.ts` | **Delete.** Links and parents only point at the same user's topics |
| `notes` | `{ userId: oid }` | title, content (may contain embedded images), summary, transcription, `topicId` (a string) | `app/actions.ts`, Java | **Delete** |
| `interviewSessions` | `{ userId: oid }` | **a copy of the CV text and its file name**, role, skills, all questions and answers, feedback, scores, CV topic titles | `lib/interview/store.ts` | **Delete** |
| `interviewAnswerScores` | `{ userId: oid }` | question, answer, topic, score, feedback, tip | `lib/interview/answerScoreStore.ts` | **Delete** |
| `interviewInsights` | **`{ _id: oid }`** | learning plan and summary | `lib/interview/insightsStore.ts` | **Delete** |
| `userResumes` | **`{ _id: oid }`** | current CV text, file name, size, hash. The uploaded file itself is not stored | `lib/interview/resumeStore.ts` | **Delete** |
| `jobReadyState` | **`{ _id: oid }`** | prompt dismissal, upload counters, CV topic plan (titles), removed CV topic keys, feedback preference | `lib/jobReady/stateStore.ts` | **Delete** |
| `jobMatches` | **`{ _id: sid }` (string)** | role, level, required and matched skills, gaps, plan. The job description is not stored | `lib/jobMatch/store.ts` | **Delete** |
| `reportCards` | `{ userId: oid }` | public card: display name, role, scores, skills, note, LinkedIn link, `slug` | `lib/reportCard/store.ts` | **Delete, first.** Page and image read it on every request, so the link stops at once. Use the existing `deleteReportCardForUser` |
| `dailyPractice` | `{ userId: oid }` | day, topic, question, answer, score, feedback | `lib/dailyPractice/store.ts`, Java | **Delete** |
| `dailyPracticeStreaks` | **`{ _id: oid }`** | current, best, last day | same | **Delete** |
| `dailyPracticeReminders` | `{ userId: oid }` | days a reminder was sent; expires after 30 days | `claimReminder` | **Delete** |
| `announcementEmails` | `{ userId: oid }` | which announcement was emailed to A, and when | `claimSend` | **Delete.** The admin "sent" total of an announcement still being sent can fall by one |
| `rag_chat_sessions` | `{ userId: sid }` (string) | last chat turns. `_id` is the string `<sid>:<sessionId>`; the browser chooses `sessionId`, so match the `userId` field, not `_id` | `lib/rag/history.ts` | **Delete** |
| `analyticsEvents` | `{ userId: sid }` (string) | first `signup`, `cv_uploaded`, `report_card_shared`, `daily_practice_answered`, with date | `lib/analytics/events.ts` | **Delete.** See "Admin counts". A shared placeholder id is impossible: `(userId, name)` is unique |
| `ai_usage` | `{ userId: sid }` (string) | AI requests per feature and UTC day; expires two days after the daily reset | `lib/aiLimits/store.ts` | **Delete** |

### Database: records shared with somebody else

| Collection | Matching query | Whose record | Decision and reason |
|---|---|---|---|
| `tasks` A created | `{ $or: [{ createdBy: oid }, { createdBy: null, userId: oid }] }` | A's. The creator is `createdBy`, or `userId` on older records without it, as in `getTasks` | **Delete,** also when assigned to B. The number of those is shown beforehand |
| `tasks` B created, assigned to A | `{ assignedTo: oid }`, after the row above | B's | **Unassign:** unset `assignedTo` and `assignedToName`. B can assign it again |
| `tasks` B created, with A in `userId` | `{ userId: oid }`, after the first row | B's; no current writer produces this | **Unset `userId`.** B stays the creator |
| `sharedTopics`, A shared | `{ sharedBy: oid }` | A's; holds `topicIds` and `sharedByName` | **Delete, first.** B loses access at once |
| `sharedTopics`, shared with A | `{ sharedWith: oid }` | B's grant to A. The topics are separate records | **Delete the grant only,** as `removeFriend` does today. B's topics are not touched |
| `friendRequests`, both directions | `{ $or: [{ from: oid }, { to: oid }] }`, any `status` | Joint; holds `fromName` and `toName` | **Delete,** as `removeFriend` does. A connection needs two people |
| `invites` sent by A | `{ inviterId: oid }` | A's: email invites (masked address and keyed hash of the address) and invite links | **Delete.** Open links then show the normal "not valid" page |
| `invites` B sent, accepted by A | `{ acceptedBy: oid }` | B's | **Anonymise:** unset `acceptedBy` and `inviteeEmailHash`, set `inviteeEmailMasked` to "Address removed". Stays "Accepted" |
| `invites` links of B used by A | `{ redeemedBy: oid }` (array) | B's | **Anonymise:** `$pull` A's id. `uses` stays, because it counts towards B's limit |
| `invites` B sent to A's address, not accepted | `{ type: "email", inviteeEmailHash: hmacEmail(address), acceptedBy: { $exists: false } }` | B's | **Close and anonymise:** first `pending` becomes `revoked`, then unset `inviteeEmailHash` and set `inviteeEmailMasked` to "Address removed". The list shows that text and "Revoked"; the link shows the normal "not valid" page. Unsetting only the hash would leave an open invite that nobody can accept |
| `announcements` written by A as admin | `{ createdBy: sid }` (string) | The service's | **Anonymise:** set `createdBy` to `"deleted"`. The field is required and nothing reads it; the text stays for all users |

### Database: counters, settings and old collections

| Collection | Matching query | What it holds | Decision and reason |
|---|---|---|---|
| `auth_rate_limits` | field `key` (a string), not `_id`: `signup`, `resend` and `reset` as `<kind>:ip:<sha256(ip)>` and `<kind>:email:<sha256(email)>`; `export:one` and `export:bulk` as `<kind>:<sha256(sid)>`; `reportcard:page` and `reportcard:og` as `<kind>:<sha256(ip)>`; new: `account-delete:password` and `account-delete:code` as `<kind>:<sha256(sid)>` | count and window; no plain address, id or IP | **Keep.** A protection that expires on its own: one hour at most, plus the database's own clean-up delay |
| `ai_spend` | none | totals per provider and month | **Keep.** Nothing about a user |
| `settings` | none | documents `featureFlags`, `aiBudgets` and, new, `privacySettings` | **Keep.** Site settings; who saved them is not stored |
| `accountDeletions` (new) | `{ _id: oid }` | dates and a pending mark; no name, address or content | **Keep until the late sweep,** then delete |
| `inventory` (unused) | `{ userId: oid }`; `{ finishedBy: oid }` | personal items; who finished a family item | **Delete** personal items; on family items **unset** `finishedBy` |
| `families` (unused) | `{ members: oid }` (array); `{ createdBy: oid }` | name, member ids | **Anonymise:** `$pull` from `members`, unset `createdBy`. First, a family whose only member is A (`{ members: [oid] }`) is deleted with the items of its `familyId` that name no other user. A family with other members keeps its name and items |
| `blogs` (unused) | `{ authorId: oid }` | posts, with author name **and email** | **Delete** |
| `blogComments` (unused) | `{ authorId: oid }` | comments, with author name | **Delete.** Other people's comments stay |

The four unused collections have no reader or writer now, but earlier versions wrote them, so an older account can still have records there. A missing collection is not an error.

### Browser

| Where | What | Decision |
|---|---|---|
| Cookie `authjs.session-token` (`__Secure-` prefix on HTTPS) | encrypted session: id, name, email, picture address, provider; up to 30 days since last use | Cleared in this browser by signing out. Other browsers keep the cookie, so the server must refuse it |
| Cookies `authjs.csrf-token`, `authjs.callback-url`; during Google sign-in also short-lived ones such as `authjs.pkce.code_verifier` and `authjs.state` | sign-in protection and return address | Expire on their own |
| Cookie `denotes_invite` | invite token during Google sign-in, one hour | Expires on its own |
| `localStorage`: `theme`, `denotes.topics.mode`, `denotes.topics.navCollapsed` | display choices | Keep: about the device, not the account |
| `localStorage`: `denotes-rag-session-id` | random chat id | Remove in this browser |
| Browser cache | interviewer voice model | Keep: no user data |

### Outside services

| Service | Exactly what is sent, and when | Can we delete it? |
|---|---|---|
| **Upstash Vector**, namespace `user:<sid>` | Text of A's notes (content, summary) and topic descriptions, with title and an address holding the note or topic id. Sent on each note or topic change and by "sync"; every chat question is also sent as a search | **Yes: delete.** Clear the namespace with the existing `resetVectorStore(userNamespace(sid))`. If Upstash fails, say so and keep it to be retried. If Upstash is not configured on this deployment, there is nothing the app can reach, so the step counts as done. The default namespace holds public pages only |
| **Google Gemini**, with **Groq** as fallback | *CV topics:* start of the CV text (size-limited), then topic titles. *Interview:* **the full CV text with every question**, role, skills, CV topic titles, transcript. *Learning plan and tips:* past roles, skills, feedback, sample questions and answers. *Daily practice:* topic, question, answer, role of the latest interview. *Job match:* the pasted job description. *Chat:* question, recent turns, matching pieces of notes. No name, email or account id is added, but a CV usually contains them | No. Kept under each provider's own terms |
| **OpenAI** | Voice note text, to structure it, when AI processing is on. The app also has an audio transcription endpoint that sends a recording; no page uses it now | No |
| **The browser's speech service** | Speaking an answer or note uses the browser's own speech recognition. Some browsers send the audio to their maker. denotes receives only text and stores no audio | No |
| **Hugging Face and jsDelivr** | The interviewer voice runs in the browser and downloads its files from them: they see the IP address and browser details, no text | Nothing of ours stored |
| **Resend, or Gmail** when Resend is not set up | Recipient address, subject and body: verification and reset links; names; shared topic titles; task title and description; invites; reminders; announcements with the first name | No. Sent messages stay in mailboxes and in the provider's records |
| **Google sign-in** | Google learns that A signs in to denotes and returns name, email, picture address and account id | We delete our copy. A can remove the connection in the Google account |
| **Vercel hosting** | All requests pass through it. Logs hold user ids, record ids, error details and counts | No. Logs expire with the hosting plan |
| **Vercel Web Analytics** | Loaded on **every page** for every visitor (`app/layout.tsx`): page address, referrer, approximate location, browser, device. No denotes account id or custom events are sent | No |
| **Database host** (`MONGODB_URI`) | everything in the tables above | Live data yes. **Backups no:** they expire on the host's schedule, which the code does not know |
| **AWS** (Java service, off by default) | The six areas' requests; it uses the same database and has no store of its own. Request logs: user id, route, status, 30 days | Live data through the shared database. Logs expire |

Not used: file storage, Vercel Speed Insights, advertising or social scripts. The page font is served by denotes itself. The camera picture in interviews stays in the browser. Copies made by others, such as a link preview or a search result of a public card, cannot be recalled.

**Logs.** `lib/logger.ts` hides fields such as email, content and password and removes email-shaped text from messages. Deletion logs only the user id, the step name and counts.

### What is left afterwards
- `invites` of other people without A's id or address; `announcements` A published, without A's id; old families with other members.
- `auth_rate_limits` rows with hashes, for up to an hour, and `ai_spend` totals.
- `accountDeletions`: the old account id and dates, until the late sweep.

### Admin counts

The funnel reads sign-ups from `users.createdAt`, CV uploads from `analyticsEvents`, and both interview steps from `interviewSessions`. Deleting all three lowers every step together, so percentages stay consistent; keeping only the events could show more CV uploads than sign-ups. User, topic, note and task totals and the "read" count of announcements fall as well. AI spend does not change.

### What readers do when A's record is missing

| Reader | Today | After the decisions above |
|---|---|---|
| `getFriends`, sharing and assignment lists | leaves the person out | no record left |
| `getPendingFriendRequests` | shows the stored name; accepting would create a friendship with nobody | no record left |
| `getSharedTopics` | stored name, topics missing | no record left |
| `getSharedTopicsByMe` | recipient "Unknown" | no record left |
| `getTasks` (Next and Java) | stored names; otherwise creator "Unknown", assignee empty | only B's own tasks, unassigned |
| `updateTask`, edit form opened before the deletion | the old assignee is refused as "not a friend" | the same; reloading fixes it. Accepted |
| Invite page and redeeming | "not valid" | the same |
| Reminder and announcement runs | leave the person out | the same |
| Profile | "Unable to load profile" | not reached: signed out |
| Actions that use only the session id (tasks, notes, topics, daily practice, preferences) | they do not look up the user | the session check treats a missing or marked user as signed out |

**Late writes.** Work already running can write once more after its collection was cleaned: re-indexing and the last sign-in date (both after the response), funnel events (not awaited), interview answers and scoring, CV topic generation, practice days and streaks, usage counters, chat turns. The late sweep therefore repeats **every** row, including the search index.

**"Download my data" today** leaves out friends, shares, invites, sign-in dates, preferences, CV file names and the CV copies inside interviews. The text offering it must not call it complete.

## Flags
| Path | Variable | Default |
|---|---|---|
| `account.selfDeletion` | `NEXT_PUBLIC_FF_ACCOUNT_DELETION === "true"` | off |
| `privacy.page` | `NEXT_PUBLIC_FF_PRIVACY_PAGE === "true"` | off |

Two new groups in `lib/featureFlags.ts`; labels "Account deletion" and "Privacy page" in `lib/admin/flagMeta.ts`. The server reads both through `resolvedFlags()`. Turning deletion off stops new requests only; the mark, the session check and the daily job do not read the flag.

## Commands
Existing: `npm install`, `npm run dev`, `npx tsc --noEmit`, `npm test -- <path>`, `npm run build`. No linter. `tsc` and the auth, invite and cron suites pass on the base commit.

## Impacted files
New files are marked +. Tests are in `test.md`.

- **Part 1, server:** + `lib/account/{types,marker,resume,dataMap,deletion,confirm}.ts`, + `lib/admin/adminCount.ts`, + `app/account-actions.ts`, `lib/auth.ts`, `app/actions.ts`, `app/api/auth/verify-email/route.ts`, `app/api/cron/practice-reminders/route.ts`, `lib/email.ts`, `lib/friends/requests.ts`, `lib/invites/landing.ts`, `lib/reportCard/store.ts`, `lib/announcements/store.ts`, `lib/dailyPractice/store.ts`, `lib/featureFlags.ts`, `lib/admin/flagMeta.ts`, `lib/invites/__testutils__/fakeDb.ts`, `FEATURE_FLAGS.md`, `QUICK_START.md`, `PRODUCTION_CHECKLIST.md`, `specs/changes/java-common-flag/roadmap.md` (a test requires every action to be listed there)
- **Part 1, pages:** + `app/profile/DeleteAccountSection.tsx`, + `app/account-deleted/{page,FocusedHeading}.tsx`, `app/profile/page.tsx`, `app/login/page.tsx`
- **Part 2, server:** + `lib/privacy/settings.ts`, + `lib/privacy/cvRemoval.ts`, + `app/admin-privacy-actions.ts`, `lib/featureFlags.ts`, `lib/admin/flagMeta.ts`, `app/sitemap.ts`, the three documents above
- **Part 2, pages:** + `app/components/PrivacyLink.tsx`, + `app/privacy/page.tsx`, + `app/admin/privacy/page.tsx`, + `app/admin/components/PrivacyClient.tsx`, `app/admin/components/AdminSidebar.tsx`, `app/layout.tsx`, `app/providers.tsx`, `app/components/home/{GuestHome,HomeClient,JobReadyCard}.tsx`, `app/components/mockInterview/MockInterviewLanding.tsx`, `app/login/page.tsx`, `app/profile/CvSection.tsx`, `app/mock-interview/MockInterviewApp.tsx`, `app/account-deleted/page.tsx`
- **Part 3:** `app/components/mockInterview/{landingContent.ts,MockInterviewLanding.tsx}`, `app/mock-interview/layout.tsx`, `app/components/home/guestFeatures.ts`, `app/profile/DownloadDataSection.tsx`
- **Part 4:** `lib/interview/{setupPrefill,messages}.ts`, `app/api/interview/start/route.ts`, `app/mock-interview/MockInterviewApp.tsx`, `MOCK_INTERVIEW_SETUP.md`

`lib/account/confirm.ts` holds the logic of the three actions (proof, code, limits, last admin), so `app/account-actions.ts` only adds the flag and the session.

## Risks
- **Every signed-in request now reads the user record once.** It is a lookup by `_id` of two fields, limited to 3 seconds.
- **Without `CRON_SECRET`** there is no automatic retry and no late sweep; the setup docs and the result page say so.
- **Search index no longer configured:** content sent earlier stays at Upstash and the app cannot reach it. The setup docs tell the owner to clear the index before removing its settings.
- **A new collection or a new personal field:** the guard test catches collections, not fields. A comment in `dataMap.ts` says to review fields.
- **CV copies when no CV is on file:** "Delete CV", and with it the choice to clear the copies, shows only while a CV is on file. Someone who deleted the CV without that choice must upload one again, or delete the account. The texts do not claim otherwise; changing it is outside this change.
- **Rolling back the code:** finish pending deletions first; they normally take seconds.
