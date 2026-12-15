# Proposal: java-common-flag

## Problem Statement
The owner wants every backend API to move to the Java service (`backend/`, Render). Today each migrated area has its own opt-in env var (`JAVA_API_TOPICS`, `JAVA_API_NOTES`, `JAVA_API_DAILY_PRACTICE`). With roughly 90 server actions and 17 route files still to move, one switch per area means one Vercel env change and one redeploy per area, and no single "everything on Java" setting. This change adds one master flag plus per-area emergency-off switches, makes a new area a one-line registry entry, and writes the migration roadmap for everything that is still in Next.

Two parts:
1. Implement the common flag in `lib/javaApi/config.ts` for the three existing areas (no user-visible change).
2. Write `roadmap.md`: an inventory of every remaining server action and API route, grouped into ordered slices, plus the end state.

## Decided by the owner
- Flag model: "one flag + emergency offs". `JAVA_API_ENABLED=true` (server-only) sends every migrated area to Java. A per-area var such as `JAVA_API_NOTES=false` sends just that area back to the Next/Mongo code.
- Existing per-area `=true` opt-in keeps working, so deployments that set `JAVA_API_TOPICS=true` do not change behaviour.
- Unknown values fail safe to off.
- AI (Gemini/Groq, OpenAI transcription, RAG with Upstash) moves to Java in later slices.
- Google sign-in / Auth.js stays in Next. Java only trusts the short-lived service token.

## Resolved semantics (final rule)
Let `M` = `JAVA_API_ENABLED === "true"` (exact, case-sensitive) and `A` = the area's own env value.

| `A` | Area is on when the shared config is valid |
| --- | --- |
| unset or empty string | `M` |
| exactly `"true"` | yes (even if `M` is off; this is today's opt-in) |
| anything else (`"false"`, `"0"`, `"off"`, `"False"`, `"TRUE"`, `" true"`, ...) | no |

In code: `on = A === "true" || ((A === undefined || A === "") && M)`, then the existing URL/secret validity check still applies (invalid shared config means off plus one warning).

Why this differs slightly from the suggested `(M && A !== "false") || A === "true"`: the suggestion treats any non-"false" value as "not off", so `JAVA_API_NOTES=off` or `=False` with the master on would leave notes on Java. An emergency-off switch must not be defeatable by a typo, and the owner asked that unknown values fail safe to off. The two rules agree on every input except non-empty `A` values other than `"true"`/`"false"` while `M` is on; there the final rule is off. For every deployment that exists today (no master, area `="true"` or unset) the result is identical, which the truth-table test pins.

## Goals
- Add `JAVA_API_ENABLED` and the semantics above, evaluated at call time (no rebuild), server-only, never `NEXT_PUBLIC_*`, never in `lib/featureFlags.ts`.
- One central registry of areas and their env names in `lib/javaApi/config.ts`; adding an area is one entry (the `JavaSlice` type, env lookup and warn-once state derive from it).
- Keep `getJavaApiConfig(slice)` and the three `isJava*Enabled()` helpers with identical signatures so no call site changes.
- Docs updated: `FEATURE_FLAGS.md`, `backend/README.md`, `QUICK_START.md`, `.claude/skills/denotes-project/SKILL.md`. `render.yaml` is not touched (see design).
- Write `roadmap.md` covering every remaining action and route.

## Non-Goals
- No new Java endpoints, no new Next call sites, no data or schema change, no UI change.
- No change to fallback behaviour, token format, URL/secret validation or timeout handling.
- No implementation of any roadmap slice.
- Not exposing the flags in the admin flag page or the browser.

## Acceptance Criteria
- [ ] With no `JAVA_API_*` switch set, `isJavaTopicsEnabled()`, `isJavaNotesEnabled()` and `isJavaDailyPracticeEnabled()` are all false, even with a valid `JAVA_API_URL`/`JAVA_API_SECRET`.
- [ ] With `JAVA_API_ENABLED=true` and a valid URL/secret, all three helpers return true and `getJavaApiConfig(slice)` returns the shared config for each.
- [ ] With `JAVA_API_ENABLED=true` and `JAVA_API_NOTES=false`, only notes is off; topics and daily practice stay on.
- [ ] With `JAVA_API_ENABLED` unset (or `false`) and `JAVA_API_TOPICS=true`, topics is on and the other two are off (existing behaviour preserved).
- [ ] With `JAVA_API_ENABLED=true` and an area var set to any value other than empty or `"true"` (e.g. `off`, `0`, `False`, `TRUE`), that area is off.
- [ ] `JAVA_API_ENABLED` values other than exactly `"true"` (`1`, `TRUE`, `yes`, `false`, empty) never turn any area on by themselves.
- [ ] The master flag never bypasses URL/secret validation: with `JAVA_API_ENABLED=true` and a missing/short secret or bad URL every area is off and one warning per area is logged without the secret value.
- [ ] Adding an area requires one entry in the registry in `lib/javaApi/config.ts` (the `JavaSlice` type and env lookup derive from it); a test iterates the registry so a new entry is covered automatically.
- [ ] `JAVA_API_ENABLED` is not in `lib/featureFlags.ts` and not a `NEXT_PUBLIC_*` name.
- [ ] `FEATURE_FLAGS.md`, `backend/README.md`, `QUICK_START.md` and the denotes-project `SKILL.md` document `JAVA_API_ENABLED`, the truth table and the emergency-off usage; every registry env name appears in `FEATURE_FLAGS.md`.
- [ ] `roadmap.md` lists every exported server action in `app/actions.ts` and `app/*-actions.ts` (102) and every route file under `app/api` (17), each assigned to exactly one slice or marked "stays in Next", with per-slice services, collections, new Render env vars, parity risks and what stays in Next, plus the end state and open owner decisions.
- [ ] Existing suites for topics, notes and daily-practice Java routing pass unchanged.

## Background
- `lib/javaApi/config.ts` today: `JavaSlice = "topics" | "notes" | "dailyPractice"`, a `SWITCH_ENV` map, a `warned` record keyed by slice, `getJavaApiConfig(slice)` (on only when the env value is exactly `"true"`, then URL/secret validity), and three `isJava*Enabled()` wrappers. `lib/javaApi/client.ts` calls `getJavaApiConfig(opts.slice ?? "topics")`.
- Call sites: `app/actions.ts` (`isJavaTopicsEnabled`, `isJavaNotesEnabled`), `app/daily-practice-actions.ts` (`isJavaDailyPracticeEnabled`).
- Java never reads these switches: they only decide whether Next calls Java. So `render.yaml` and the Java service need no change.
- Established pattern: `specs/changes/java-backend-foundation`, `java-notes-slice`, `java-daily-practice-slice`, `java-render-deploy`.
