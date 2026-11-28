# Signoff: merge-topics-view-modes

Generated: 2026-11-28T10:30:43Z
Branch: feature/merge-topics-view-modes

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | OK | All ticked except "Run tsc, npm test, build", which this review ran; the optional tree.ts extraction is marked SKIPPED |
| 2 Spec conformance | OK | Both views are straight moves of the old pages (diff shows only wrapper removal and controlled props); no hallucinated imports; impacted files match design.md |
| 3 Acceptance criteria | OK | See below; criterion 7 is covered only by a fetch-count test plus a loading placeholder (documented gap) |
| 4 Safety and hygiene | OK | No new server code; no secrets, console.log or TODOs; no new env vars; no tests skipped or removed |
| 5 Jest | OK | 46 suites, 304 tests pass |
| 6 tsc and build | OK | tsc --noEmit exit 0; npm run build succeeds (/topics and /topics-view built) |

## Acceptance Criteria
- [x] Toggle with aria-pressed — app/topics/TopicsModeToggle.tsx:25-31
- [x] Default Edit — lib/topics/mode.ts:19
- [x] mode=edit/view, invalid ignored — lib/topics/mode.ts:7,19
- [x] URL beats stored — lib/topics/mode.ts:19
- [x] Toggle uses router.replace, keeps params, writes localStorage — app/topics/TopicsWorkspace.tsx:73-83
- [x] Search, subject tab and selected topic survive a toggle — state lifted at TopicsWorkspace.tsx:48-54
- [x] No view mounts before mode resolves — TopicsWorkspace.tsx:88-91 (placeholder)
- [x] Read-only has no mutation controls other than the Edit button — TopicsReadView.tsx (unchanged old body plus Edit button at ~309); test TopicsReadView.test.tsx:64
- [x] Read-only keeps /topics-view capabilities — diff vs main shows no removals
- [x] Edit keeps /topics capabilities — diff vs main shows no removals
- [x] Read-only "Edit" action — TopicsReadView.tsx:309-320, TopicsWorkspace.tsx:111
- [x] topicId deep link in both modes — TopicsEditView.tsx:273-283, TopicsReadView.tsx:57-64
- [x] action=new forces Edit and opens the create form once — TopicsWorkspace.tsx:62-65, TopicsEditView.tsx:285-288
- [x] /topics-view redirect, forwards topicId, flag-off falls back to /topics — app/topics-view/page.tsx:12-13
- [x] Single Topics nav entry, home View tile removed — Navigation.tsx, app/page.tsx
- [x] Three Open topic links use buildTopicsHref(mode view, matchedTopic.id) — ProgressPanel.tsx:135, LearningPlanPanel.tsx:197, InterviewProgressWidget.tsx:189
- [x] viewPage off means Edit-only; navigation.topicsView removed — TopicsWorkspace.tsx:92, lib/featureFlags.ts
- [x] Sitemap and docs updated — app/sitemap.ts, FEATURE_FLAGS.md, docs/LLD.md, SKILL.md
- [x] tsc, tests, build pass — run in this review

## Known issues
None blocking. Criterion 7 and the visual aspects (sticky toggle bar, real-browser flash) were not verifiable in jsdom. Switching mode remounts and refetches, as the design intends. Remaining /topics-view mentions are the redirect shim and its tests, the flag docs and historical specs.
