# Jim v2 progress

Plan: `docs/feature-plan.md`. Branch: `feature/jim-v2` (never push, merge or deploy; that is the author's call).

## Status
| Phase | Status (not started / in progress / done) | Date | Commit |
|---|---|---|---|
| 0 Orientation, safety net, e1RM bug | done | 2026-12-13 | see `git log feature/jim-v2` ("Jim v2 phase 0: ...") |
| 1 Statistics toolkit and data-quality layer | not started | | |
| 2 Error log and report | not started | | |
| 3 Bodyweight log | not started | | |
| 4 Plate and bar inventory, warm-up generator | not started | | |
| 5 Unilateral tracking | not started | | |
| 6 Rest timer | not started | | |
| 7A Gym calibration: engine | not started | | |
| 7B Gym calibration: UI and integration | not started | | |
| 8 Comeback cues | not started | | |
| 9 Race your last session | not started | | |
| 10A What works for you: engine 1 + harness | not started | | |
| 10B What works for you: engine 2 + gates | not started | | |
| 11 What works for you: UI | not started | | |
| 12 Final QA and docs | not started | | |

## Commands
All verified on 2026-12-13 (Node, macOS). `node_modules` is already installed; use `npm ci` on a clean checkout.
- Install: `npm ci`
- Dev server: `npm run dev`
- Typecheck: `npx tsc --noEmit`
- Lint: **none configured** (no ESLint in the repo). `tsc --noEmit` with `noUnusedLocals` is the only static gate. See Open questions.
- Tests: `npm test` (Vitest, `environment: 'node'`, files `src/**/*.test.ts` only, so no `.test.tsx`). IndexedDB tests import `fake-indexeddb/auto`. About 3 s, 35 files / 291 tests after Phase 0.
- Single test file: `npx vitest run src/domain/e1rmInvariant.test.ts`
- Build: `npm run build` (runs tsc, vite build, then postbuild). `npm run build:pages` uses the Pages base path; never change `/workout-tracker/`.
- Preview / e2e: `npx vite preview --port 4173`, then `BASE_URL=http://localhost:4173/ npm run e2e` (Playwright Chromium is installed; not in CI).
- Quick visual check: a Node Playwright script run from the repo root (so it resolves `playwright`) against the preview server, e.g. `/dev/components` at 360 px, light and dark (`colorScheme`).

## Code map
- **Data model:** `src/domain/types.ts` (weights always kg; `Workout`, `WorkoutExercise`, `WorkoutSet`, `Exercise` (`equipment`, `trackingType`, `cableHeights`, `weightStepKg`, `repRange`), `Gym` (`id, name, demo?`), `Settings`, `PersonalRecord`, `DayNote`).
  - Tracking types: `weight_reps | weighted_bodyweight | assisted_bodyweight | reps_only | duration | distance_duration`. Equipment values: `Barbell, Dumbbell, Smith Machine, Machine, Cable, Kettlebell, Band, Bodyweight, Assisted, Other` (see `DEFAULT_WEIGHT_STEPS_KG`). There is no separate "plate-loaded / lever" value.
- **DB schema and migrations:** `src/db/db.ts` (Dexie, `CURRENT_DB_VERSION = 3`; stores `exercises, workouts, templates, meta, gyms, personalRecords`). Migration tests: `src/db/db.migration.test.ts` (v1 to v3, v2 to v3). Settings, folders, day notes, home tiles and app state live in the `meta` store as key rows; meta keys are the `MetaKey` union in `src/db/repo.ts`.
- **Repository:** `src/db/repo.ts` (`loadAll`, `getMeta`/`setMeta`, `putWorkouts`, `replacePersonalRecords`, `replaceAllData`, `bulkAddMissing`, demo row deletes).
- **Store:** `src/store/appStore.ts` (Zustand, write-through to IndexedDB). `init` (also runs the one-time PR rebuild, `PR_HISTORY_VERSION`), `importBackup` (replace / merge), `loadDemoData` / `clearDemoData`, `rebuildPRs`, settings and meta setters. UI state: `src/store/uiStore.ts` (toasts with undo). Selectors: `src/store/selectors.ts`.
- **Backup:** format and validation in `src/domain/backup.ts` (`BACKUP_VERSION = 1`, `validateBackup`, `mergeById`, `sanitizeAppState`, `mergeAppState`); building in `src/lib/backupActions.ts` (`buildBackup`, `exportJsonBackup`, `exportCsv`); import in `appStore.importBackup`. Round-trip test: `src/store/backupRoundTrip.test.ts`. **Old-backup fixture:** `src/test/fixtures/backup-pre-v2.json` (frozen, never regenerate), tested by `src/store/oldBackupFixture.test.ts` (replace on empty, replace over data, merge, merge twice).
- **CSV:** `src/domain/csv.ts` (one row per set, Strong-style column order; append new columns at the end only).
- **Demo data:** `src/domain/demo.ts` (`generateDemoData(now, newId)`, seeded and deterministic, ~14 months PPL, gyms `demo-gym-main` "Demo Gym Downtown" and `demo-gym-travel` "Demo Hotel Gym", rows tagged `demo: true`). Load and clear in `appStore`. Test: `src/domain/demo.test.ts`.
- **e1RM, BEST, volume, records:** `src/domain/records.ts` (`estimate1RM`, `EPLEY_MAX_REPS = 12`, `setE1RM`, `compareSets` (BEST rule), `statSets` (working sets: completed normal, failure, drop; warm-ups only with the setting), `computeRecords`, `workoutVolume`, `REP_MAX_TARGETS`). Working-set rule itself: `countsInStats` in `src/domain/sets.ts`.
- **e1RM invariant and display guard (Phase 0):** `src/domain/e1rmCheck.ts` (`heaviestLoadKg`, `checkE1RM`, `checkE1RMOverSets`), `src/lib/e1rmDisplay.ts` (`e1rmForDisplay`: guard plus high-rep flag), `src/lib/invariants.ts` (`reportInvariant`, `setInvariantReporter` for Phase 2, deduped per page load). Tests: `src/domain/e1rmInvariant.test.ts` (property test), `src/domain/e1rmRegression.test.ts`, `src/store/prHistoryRebuild.test.ts`.
- **PRs:** `src/domain/prs.ts` (`detectPRs` live, `buildPRHistory` replay, `PR_HISTORY_VERSION = 2`).
- **Trends:** `src/domain/trends.ts` (`monthlyLiftTrend`, `sessionTrendValue`, `topTrendLifts`, `monthlyMuscleTrends`); display helpers `src/lib/trendDisplay.ts`; charts `src/components/Trend.tsx`.
- **Recaps:** `src/domain/recap.ts` (`computeRecap`, `bestE1RMs`, `availableRecaps`); display `src/lib/recapDisplay.ts`, `src/components/RecapCards.tsx`.
- **Plateaus:** `src/domain/plateau.ts`. **Progression hints:** `src/domain/progression.ts`. **Weight steps:** `src/domain/weightSteps.ts` (`effectiveStepKg`). **Plates:** `src/domain/plates.ts` (greedy) and `src/components/PlateCalculator.tsx`. **Units:** `src/domain/units.ts`. **Muscles and weekly sets:** `src/domain/muscles.ts` (`muscleSets`, `weekPeriod`, `monthPeriod`, `DAY_MS`, `targetFor`, `lastTrained`). **Day notes:** `src/domain/dayNotes.ts` (categories sick, injured, travel, holiday, work, rest, other). **Durations / forgotten workouts:** `src/domain/duration.ts`. **Supersets:** `src/domain/superset.ts`. **Workout edits:** `src/domain/workoutOps.ts`.
- **PREVIOUS matching:** `src/domain/previous.ts` (`findPreviousPerformance`; same-gym preference, "other gym" fallback). Used in `src/screens/workout/WorkoutEditor.tsx`.
- **Active workout screen:** `src/screens/workout/ActiveWorkoutScreen.tsx` (header, gym, banners) and `src/screens/workout/WorkoutEditor.tsx` (cards, set rows, menus, sheets; shared with Edit workout). Per-exercise context (records, hints, plateaus) is memoised in `src/screens/workout/useExerciseContext.ts`. Summary: `src/screens/workout/SummaryScreen.tsx`, `src/components/WorkoutSummary.tsx`.
- **Components:** `SetRow.tsx` (+ `SetTableHeader`, `columnsFor` in `src/lib/format.ts`), `ExerciseCard.tsx`, `BestLine.tsx`, `PreviousCell.tsx`, `ProgressionHint.tsx`, `GymSelector.tsx`, `ui.tsx` (Button, Card, Chip, Sheet, MenuList, EmptyState, PageHeader, Tabs), `shell.tsx` (nav, ResumeBar), `inputs.tsx` (NumberInput), `icons.tsx` (24 px, 1.8 stroke, `currentColor`).
- **Home (Workout tab) tiles:** `src/screens/WorkoutHome.tsx`, `src/screens/home/{TileGrid,tiles,tileInfo}.tsx`, layout logic `src/domain/homeLayout.ts` (in backups as `appState.homeTiles`).
- **Other screens:** `src/screens/` History, Calendar, Recaps, Trophies (Records, `/history/records`), WorkoutDetail, Exercises, ExerciseDetail (lazy, `/exercises/:id`; Records tab with gym filter, Charts tab), TemplateEditor, FolderPlan, Settings (`/settings`), Gyms (`/settings/gyms`). Routes: `src/App.tsx`.
- **Settings:** type and defaults in `src/domain/types.ts`; migration in `weightSteps.ts` (`migrateSettings`); UI `src/screens/SettingsScreen.tsx`.
- **Tokens and styles:** `src/styles/tokens.css` (all colours, radii, fonts, `--heat-0..4`, `--color-hint-*`, `.wrap-*` recap themes), mapped in `tailwind.config.js`; `src/styles/index.css`.
- **Gallery:** `src/screens/DevComponentsScreen.tsx` at `/dev/components`.
- **Test helpers:** `src/test/fixtures.ts` (`set`, `we`, `workout` builders).
- **No-emoji guard:** `src/noEmoji.test.ts` and `src/lib/noEmoji.ts`.
- **Workers / idle:** the codebase has no Web Worker and no `requestIdleCallback` yet.

## Decisions log
- 2026-12-13: The plan file was `docs/jim-feature-plan.md` (untracked); renamed to `docs/feature-plan.md`, the name the plan's own prompts and the author's prompt use.
- 2026-12-13: There is no linter in the repo. Not adding one in Phase 0 (unrelated change); "lint" in the definition of done means `tsc --noEmit` until the author decides. See Open questions.
- 2026-12-13: **e1RM bug root cause:** before commit 78df7fd (9 Dec 2026, already on `origin/main` and deployed), `epley1RM` returned no estimate above 12 reps. 30-rep sets dropped out of every e1RM scope (records, BEST line, PR table, trends, recaps), so an older, lighter set such as 8 kg × 12 (11.2 kg) stayed "best" while 12 kg × 30 was being lifted. 78df7fd replaced it with `estimate1RM` (Epley to 12 reps, then Mayhew scaled to meet Epley at 12), which is monotone in reps and never below the weight, and bumped `PR_HISTORY_VERSION` to 2 so the stored PR table is rebuilt once. Phase 0 audited every other candidate cause from the plan. All e1RM call sites go through `setE1RM` over the same `statSets`, so warm-up and drop handling are consistent between scopes. Gym and month scoping filter workouts only. The PR table rebuild works (tested). Assisted lifts have no e1RM. Display rounds to the nearest 0.1. Weights are stored in kg and converted only for display. None of these is a second cause; the property test over random histories finds no violation.
- 2026-12-13: **Phase 0 did not change the shared e1RM or PR code.** No PR, BEST or volume number changes. What the author already saw after the 78df7fd update: high-rep sets got e1RMs, so the Trophies list could gain e1RM PRs on 13+ rep sessions and lose some later e1RM rows that a high-rep set had already beaten; recap Strength and Trends values for high-rep lifts went up.
- 2026-12-13: **High-rep display:** the estimate is still shown, with a quiet marker. BEST line: "e1RM 20.6 kg (high reps)", muted, with screen-reader text "a rougher estimate". Records tab: "High-rep estimate, from 12 kg × 30. Estimates from more than 12 reps are rougher." High-rep means the best e1RM's source set has more than `EPLEY_MAX_REPS` (12) reps. Trend tiles, charts and recaps get no marker; their values are invariant-tested.
- 2026-12-13: **Runtime guard placement:** `e1rmForDisplay` guards the two headline e1RM displays, the BEST line on exercise cards (active workout and edit) and Records → Best est. 1RM (respects the gym filter). On failure the BEST line drops the e1RM part (the best set is already shown) and Records shows the best set in its place. Trend tiles, charts, recaps and PR rows are covered by the property test, not a runtime guard; they can be added if Phase 2 shows a need. The guard is O(1) and safe on the active-workout render path.
- 2026-12-13: The invariant compares e1RM against the set's `weight`, the same quantity e1RM is computed from (added weight for weighted bodyweight). Bodyweight-based effective loads (Phase 3) apply to the new analysis code, not to the existing e1RM display.
- 2026-12-13: Property tests use an in-test seeded PRNG (mulberry32) and randomised loops, not `fast-check`. No new dependency. Phase 1 may still add `fast-check` if it helps.
- 2026-12-13: The old-backup fixture was generated once from demo data plus every other kind of user data (notes, rep range, weight step, cable heights, custom exercise, template, folder cycle, day note, settings, intensity, plateau snooze, dismissed recap, comparisons, home tiles, a workout in progress), with the same steps as `backupRoundTrip.test.ts`. Stored as compact JSON (576 KB). The generator was a throwaway; the fixture must stay in the pre-v2 format, so it is never regenerated.

## Open questions for the author
- **Did you see the low lateral-raise e1RM before or after the 9 December update** (the one with intensity ratings)? The cause found is fixed in that update. If you still see an e1RM below a weight you lifted on the current app, send the exercise and the set (weight × reps), and whether a gym filter was on. With Phase 0, such a value is hidden and reported instead of shown.
- **Linting:** the repo has no ESLint. Add one (a separate small change), or keep `tsc --noEmit` as the only static check?
- **Demo vs real data in analysis:** the plan says demo data is kept out of analysis of real data "the same way the app already separates them". The app doesn't separate them: demo workouts count in every stat until cleared. Proposal for Phase 1: analysis uses only non-demo workouts when any real workout exists, otherwise only demo workouts. Fine?
- The plan's "Demo Gym 2" (Phase 7A) will be the existing "Demo Hotel Gym" (`demo-gym-travel`) unless you'd rather have a third demo gym. Note that the demo leg press is already built to be much lighter at the hotel gym.

## Last session
- Done (Phase 0, 2026-12-13): branch `feature/jim-v2` created. Baseline green: tsc, 273 tests, build. Plan renamed to `docs/feature-plan.md`. Code map written. Old-backup fixture and its import tests added (replace on empty, replace over data, merge, merge twice). e1RM root cause identified (fixed earlier in 78df7fd) and audited across every scope. Added a regression fixture for the author's case across records (all and per gym), the display guard, PR history and live PR detection, the 12-month trend and the monthly recap; it also shows the old function reproduces the bug. Added a test for the one-time PR-table rebuild. Added the e1RM invariant checker, a property test (demo plus 40 seeded random histories, warm-ups counted or not, every e1RM-producing function) and a runtime display guard with a reporter hook. Added the high-rep marker on the BEST line and Records tab, plus gallery states for BestLine with high reps at short and long numbers (checked at 360 px, light and dark). One README line documents the marker and guard. Mutation check: temporarily restoring the old "no estimate above 12 reps" rule makes the regression and property tests fail in every scope.
- Not finished (and exact state): nothing in Phase 0 is open.
- Resume exactly here: Phase 1 (statistics toolkit and data-quality layer), starting with `src/lib/analysis/config.ts`. Read the "Open questions" first; the demo-vs-real separation answer affects Phase 1.
- Gotchas for next time:
  - Vitest only picks up `src/**/*.test.ts`, not `.tsx`. Environment is `node`; IndexedDB tests need `import 'fake-indexeddb/auto'`.
  - `import.meta.env.DEV` is true under Vitest, so `reportInvariant` logs `console.error` in tests. Spy on it when a test plants a failure.
  - `reportInvariant` dedupes per page load (module-level Set). Tests that expect a report need distinct detail values.
  - Demo data is generated relative to `Date.now()` in the app; tests should pass a fixed `now` to `generateDemoData`.
  - The demo history never puts a 13+ rep set above an earlier heavy set in a way that hits the old bug. Only the random histories catch it, so keep them in the property test.
  - `computeRecap` needs `exMap` with tracking types; `RecapRef` months are 0-based.
  - `noUnusedLocals` is on: remove unused imports or `tsc` (and so `npm run build`) fails.

## Next prompt
```
Continue the Jim v2 work. Read docs/PROGRESS.md, then in docs/feature-plan.md read
"How this plan is run", "Ground rules", "Shared definitions", "Session protocol and
handoff" and the section for Phase 1. Do that phase only, following the
session protocol, and stop at a clean checkpoint.
```
