# Jim — workout tracker

A minimal, local-first workout logger in the style of Strong/Hevy. It's an installable PWA that works fully offline. There's no backend and no account. All data stays on your device, in IndexedDB.

**Live app:** https://willowlc.github.io/workout-tracker/

> **Never change the domain or base path** (`/workout-tracker/`). Browser data is tied to the URL's origin, so the app at a new URL starts empty. If you ever have to move it: **Settings → Export JSON backup**, switch to the new URL, then **Import**.
>
> **On iOS, removing the home-screen app deletes its data.** Export a backup first.

## Install on your phone

- **iPhone (Safari):** open the live URL → Share button → **Add to Home Screen**. On iOS, an installed app keeps its storage more reliably than a Safari tab.
- **Android (Chrome):** open the live URL → ⋮ menu → **Install app** (or accept the install prompt).

After the first load the app works in airplane mode, including a cold start.

## Updates

1. Push to `main`, or run `npm run deploy`, which commits any pending changes and pushes.
2. GitHub Actions (`.github/workflows/deploy.yml`) runs `npm ci`, `npm test` and `npm run build`, then publishes to GitHub Pages.
3. Open copies of the app check for updates at startup, when they come back to the foreground, every 60 minutes, and when you tap **Settings → Check for updates**. When a new version has been downloaded, an **"Update available — Reload"** banner appears.
   - During a workout the app never reloads. The banner shows only on the Workout tab, and the update is applied after you finish or cancel.
4. Updates never touch your data. Schema changes go through Dexie versioned migrations (`src/db/db.ts`), and there's a test for them.

## Development

```bash
npm install
npm run dev            # dev server
npm test               # Vitest: domain rules, DB migrations, backups, analysis (harness at reduced seed counts)
npm run test:harness   # What works for you validation harness at full seed counts (about 100 s)
npm run build          # type-check + production build (base "/")
npm run build:pages    # production build with the GitHub Pages base path
npm run preview        # serve the build (use preview:pages after build:pages)
npm run e2e            # Playwright: full "definition of done" scenario + offline cold start
npm run e2e:update     # Playwright: update banner flow (rebuilds while the app is open)
npm run e2e:progress   # Playwright: progress features with demo data (hints, gyms, plateau, PRs, recaps)
npm run deploy         # commit if needed + push → auto-deploy
npm run icons          # regenerate the app icons + favicon
npm run media          # re-download/resize exercise photos (macOS)
```

The e2e scripts run against a preview server, which must already be running: `BASE_URL=http://localhost:4173/ npm run e2e`. They need Chromium, installed with `npx playwright install chromium`. They aren't part of CI.

The component gallery for design work is at **`/dev/components`**. It shows every key component in its main states, using mock data.

### Documentation

| File | For | What's in it |
|---|---|---|
| `README.md` (this file) | Developers, Claude Code | Setup, deploys, folder structure, every rule as implemented |
| [`docs/product-overview.md`](docs/product-overview.md) | Brainstorming new features | What Jim does today, screen by screen, the data it keeps, what it computes, and known gaps |
| [`docs/design-brief.md`](docs/design-brief.md) | A UI redesign (Claude Design) | Users, constraints, every screen and component with its states, the token system and the hand-off format |
| [`docs/native-ios.md`](docs/native-ios.md) | Building the iPhone app | Capacitor project, what differs from the web app (automatic backups, share sheet, haptics, rest notifications), build and run |
| [`docs/app-store/README.md`](docs/app-store/README.md) | Submitting to the App Store | Name and trademark check, listing text, keywords, privacy label and age rating answers, review notes, screenshots (`npm run store:screens`), support and legal pages (`npm run legal:site`), checklist |
| `CLAUDE.md` | Claude Code | Hard rules: no emoji, never change the base path, run the tests |

## Stack

React 18 + TypeScript + Vite · Tailwind CSS (layout only) · Zustand · Dexie (IndexedDB) · React Router · Recharts · dnd-kit (drag to reorder) · canvas-confetti · html-to-image · vite-plugin-pwa (Workbox) · Vitest · Playwright (e2e scripts). Confetti and html-to-image are bundled and precached, so they work offline.

## Folder structure

```
src/
  domain/        Pure logic, no React or DB. Everything here is unit-tested.
    types.ts       Data model (weights are always stored in kg)
    intensity.ts   Workout intensity rating (1-10): validation, labels, bands, averages
    sets.ts        Set numbering, set-type toggling, placeholder commit on check-off
    previous.ts    PREVIOUS lookup + position matching
    records.ts     Best set, e1RM (Epley up to 12 reps, Mayhew above), volume, records, rep maxes
    prs.ts         Live PR detection (best set / e1RM / session volume) + the PR history table
    progression.ts Rep ranges + double-progression suggestions
    weightSteps.ts Weight steps per equipment, settings migration
    muscles.ts     Sets per muscle, weekly targets, muscle-map levels
    plateau.ts     Plateau detection
    volumeComparison.ts  Silly volume comparison picker
    recap.ts       Monthly / yearly recap aggregation (including intensity)
    duration.ts    Real workout length, forgotten workouts, catching up missed sets
    demo.ts        Demo data generator
    superset.ts    Superset blocks, labels, next-set order
    workoutOps.ts  Immutable workout edits (add/remove/replace, link supersets, finish)
    templates.ts   Template <-> workout, structure comparison, template editing
    search.ts      Fuzzy library search + alphabetical sections
    units.ts       kg/lb conversion, clock parsing/formatting
    plates.ts csv.ts backup.ts history.ts
    bodyweight.ts  Bodyweight log: one entry per day, chart series, 30-day change, relative strength, CSV
    inventory.ts   Plates and bars per gym, remembered bar, nearest loadable weight
    warmup.ts      Warm-up schemes and the warm-up set generator
    unilateral.ts sideBalance.ts  Left/right sets (reps = weaker side) and the left vs right line
    restTimer.ts   Rest timer rules (pure); state in store/restTimerStore.ts
    calibrationOverrides.ts gymConversion.ts  Manual gym differences; converting ghosts between gyms
    comebackWeights.ts  Comeback weights rounded to the step / loadable with the gym's plates
    race.ts        Race your last session
    hiddenInsights.ts   Insights the user hid
  data/          volumeComparisons.ts (the "that's about 7 grand pianos" library)
  db/            Dexie schema + migrations (db.ts), seed library (seed.ts), muscle tags (seedMuscles.ts), repository (repo.ts)
  store/         Zustand: appStore (data, write-through to IndexedDB), uiStore (toast, next-set highlight), pwaStore
  pwa/           Service-worker registration & update checks, persistent storage, install detection
  lib/           Formatting, file download, haptics, backup actions, confetti, PNG share, recap display
    analysis/      v2 analysis, pure and computed from history (never stored): config.ts (every threshold),
                   stats.ts (statistics toolkit), loads.ts, sessions.ts (shared pipeline), quality.ts (typo filter),
                   invariants.ts, calibration.ts, comeback.ts, windows.ts, insights.ts, goodDay.ts, comebackInsights.ts
    calibrationCache.ts comebackCache.ts insightsCache.ts  Memoised by data version; idle on workout screens
    insights.worker.ts  The one Web Worker (What works for you)
    errorLog.ts errorReporting.ts reportShare.ts  Local error log and shareable report
    invariants.ts e1rmDisplay.ts  Runtime checks: a failing number is hidden and logged
  components/    Visual components. Data comes in through props only, no fetching.
                 SetRow, SetTypeBadge, PreviousCell, BestLine, PRBadge, ExerciseCard,
                 SupersetBracket, WorkoutSummary, ExercisePicker, ExerciseList,
                 HistoryCard, Calendar, PlateCalculator, ReorderList, ExerciseForm, shell.tsx, ui.tsx,
                 ProgressionHint, Plateau, GymSelector, WeeklySets, MuscleMap, MuscleSelect, PRToast,
                 TrophyWall, VolumeComparisonLine, RecapCards, IntensityPicker, Trend
  screens/       Containers that connect the store and domain to components (dev/ holds the gallery sections)
  test/          Fixtures (incl. the frozen pre-v2 backup), synthetic history generator and harness helpers
  styles/        tokens.css (ALL colours/radii/fonts) + index.css
scripts/         icon generator, postbuild (404.html), deploy, e2e
```

### Restyling

Every colour, radius and font is a CSS variable in `src/styles/tokens.css` (muscle-map shading is `--heat-0` … `--heat-4`, hint chips `--color-hint-*`). `tailwind.config.js` maps Tailwind colour names (`bg-surface`, `text-muted`, `text-warmup`, `border-ss1`…) to those variables, so no component hard-codes a colour. A redesign only needs to change `tokens.css` and the files in `src/components/`. Screens contain almost no styling beyond layout.

## Domain rules (as implemented)

- **Exercise memory is global.** History belongs to the exercise, not to a workout or template.
- **PREVIOUS** comes from the most recent *finished* workout that contains the exercise, whichever workout or template that was. The in-progress workout is ignored. Rows are matched by position: warm-ups match warm-ups, and every other set type matches by position among the non-warm-up sets. Extra rows reuse the last set of the same kind. If there's no history, the cell shows `—`.
- **Placeholders:** PREVIOUS values appear as grey ghost text in the inputs. Checking a set off without typing saves those values. Tapping the PREVIOUS cell copies its values into the inputs. If there's no history, a template's target reps are used as the reps placeholder.
- **Ad-hoc exercises** start with as many sets as last time's working sets (normal + failure), with a minimum of 1.
- **BEST:** heaviest weight wins, and reps break ties. So 100×5 beats 97.5×10, and 100×6 beats 100×5. Warm-ups are excluded unless *Count warm-ups in stats* is on. Normal, drop and failure sets all count. Per tracking type:
  - weighted bodyweight: most added weight, then reps
  - assisted: **least** assistance, then reps
  - reps-only: most reps
  - duration: longest
  - distance: longest distance, then fastest time
- **e1RM** (estimated one-rep max, `estimate1RM` in `domain/records.ts`):
  - 1 rep: the weight itself.
  - 2–12 reps: Epley, `w × (1 + reps/30)`.
  - 13+ reps: the Mayhew et al. (1992) curve, `100w / (52.2 + 41.9 e^(-0.055 reps))`, scaled so it meets Epley exactly at 12 reps. Epley keeps climbing in a straight line and overstates high-rep sets; Mayhew flattens out (it never reaches 2× the weight). So 12 kg × 30 lateral raises estimates 20.6 kg, above both the 12 kg lifted and 8 kg × 12 (11.2 kg).
  - When the best estimate comes from a set of more than 12 reps, the BEST line says "(high reps)" and the Records tab adds "High-rep estimate, from 12 kg × 30". An e1RM below a weight actually lifted in the same scope is never shown: `lib/e1rmDisplay.ts` checks it (`domain/e1rmCheck.ts`), shows the best set instead and reports the failure (`lib/invariants.ts`). `domain/e1rmInvariant.test.ts` checks every e1RM-producing function over demo and random histories.
  - Before December 2026, sets above 12 reps got no estimate at all, so a light high-rep exercise could show an e1RM *below* the weight you lift for 30 reps. The stored PR history is rebuilt once on the first start after the update (`PR_HISTORY_VERSION` in `domain/prs.ts`, remembered in `meta.prHistoryVersion`), so those sets now count for e1RM records, the e1RM chart, trends and recaps.
- **PRs:** best set, best e1RM and best single-session volume for the exercise. Sets are replayed in the order they were completed, so a later set in the same workout has to beat the earlier ones too. The volume PR goes to the set that pushes the session past the old record.
- **Set types:** tap the set number to choose one.
  - Normal and failure (F) sets are numbered.
  - Warm-up (W) and drop (D) sets aren't numbered. Drop sets are indented under the set before them.
  - Choosing the current type again switches the set back to Normal.
- **Supersets:** use "Superset with…" from the set menu or the exercise's ⋯ menu. Groups of three or more exercises work too.
  - Completing a set moves the highlight to the same round of the next exercise in the group (A1 → B1 → A2).
  - Warm-ups aren't part of the rounds: an exercise's warm-ups come before its first working set, so A's first working set still pairs with B's.
  - A set with a drop set after it goes to that drop set first.
  - Groups are saved in history and in templates, and drag-reordering moves a whole group together.
- **Rest timer (optional, off by default):** Settings → Workout → Rest timer. While it's off, nothing of it shows anywhere. When it's on, checking off a set starts it (in a superset, after the last exercise of the round; not before an open drop set). It shows as a small strip under the active-workout header (−15 s, +15 s, Skip with Undo; "Rest ended 0:40 ago" afterwards) and as "Rest 1:32" in the ResumeBar on other tabs. Settings: default rest, start automatically, sound. Each exercise can have its own rest, or none, from its ⋯ menu (`Exercise.defaultRestSeconds`, in backups). The timer is stored as an end timestamp in localStorage (`jim.restTimer.v1`), so it survives backgrounding and reloads. At zero it vibrates (Android) and beeps if sound is on, only while the app is open: a phone that was locked or in another app shows how long ago rest ended instead. Rules: `src/domain/restTimer.ts`.
- **Haptics:** completing a set gives a short tick. Android uses the Vibration API. iPhones don't support it, so on iOS 18+ the app toggles a hidden native switch, which plays the system haptic; older iOS gets nothing.
- **Templates** store structure only: exercises, set types, supersets and optional target reps. Weights always come from PREVIOUS.
- **Folders & weekly split:** folders still come from each template's `folder` name. Folder order and each folder's weekly plan (Monday to Sunday, one template or a rest day per day) are saved in the `folders` meta row and included in JSON backups. Tapping a folder opens its planner. On the Workout screen, the week strip and a "Today" badge show that day's template. Templates are reordered within their folder via `Template.order`; templates with no order sort last, by name.
- **Folder schedules & today's workout:** each folder is scheduled either by *days of the week* (the weekly plan above) or as a *repeating cycle* (`FolderInfo.mode` / `cycle`: template IDs and `null` rest days, e.g. Push, Pull, Legs, Rest). Folders without a weekly plan default to a cycle of their templates in order. Your place in a cycle comes from history: each rest slot uses up one calendar day, and a missed workout waits for you instead of being skipped (`src/domain/schedule.ts`). The Workout screen suggests today's workout from the folder your most recent template workout came from, so training once from another folder switches the suggestion there. "Start empty workout" is a muted button at the bottom of the screen. Folder headers collapse: tap the name to hide or show its templates (saved as `FolderInfo.collapsed`); the week strip or cycle label and the arrow open the folder's schedule.
- **Intensity** (`domain/intensity.ts`, `components/IntensityPicker.tsx`): how hard the whole workout felt, 1 (easy) to 10 (all out), stored as `Workout.intensity`. The finish summary asks **How hard was it?** under the quote: ten buttons, filled up to the chosen value like a meter, with a word for it (1–2 Very easy, 3–4 Easy, 5–6 Moderate, 7–8 Hard, 9 Very hard, 10 All out). Tapping the chosen number again clears it. It saves immediately (`rateWorkout` in the store; records don't depend on it, so nothing is rebuilt) and can be set or changed later on the workout's detail page. History cards show it (gauge icon, "7/10"); the CSV export has a *Workout Intensity* column. Unrated workouts are left out of every average.
- **Gym:** chosen inside a workout (header under the timer). Changing it there also becomes the default for the next workouts (`settings.currentGymId`).
- **Cable height:** every cable exercise (Cable equipment, or "cable" in the name) has "Cable height" in its ⋯ menu. It is free text, saved per gym (`Exercise.cableHeights`), and shown on the exercise card.
- **Plate calculator** (`components/PlateCalculator.tsx`, `domain/plates.ts`): on barbell weight-and-reps exercises, the weight input's strip has **Plates**. The sheet shows the total and bar weight, a drawn barbell loaded with the plates per side, and the same plates as chips. Since v2 it uses **the plates and bars this gym has** (Settings → Gyms → Edit; `domain/inventory.ts`; default kg 25 / 20 / 15 / 10 / 5 / 2.5 / 1.25, lb 45 / 35 / 25 / 10 / 5 / 2.5, with limited pairs respected), remembers the bar per exercise and gym, and solves exactly rather than greedily (`solvePlates`: fewest plates, then heaviest first). When the weight can't be made it offers the nearest loads on either side as chips; plates in another unit show both ("Loaded 225 lb = 102.1 kg"). **Warm-up sets** (exercise ⋯ → Add warm-up sets, `domain/warmup.ts`, Standard or Short in Settings) ramp to the first working weight with loadable weights, and are inserted as W sets so working-set ghosts don't shift. On the drawing, heavier plates are taller and thicker; the big ones use the accent scale (`--heat-4` … `--heat-1`) and change plates are grey. Weights are written under the right-hand sleeve, one label per run of identical plates ("3×25"); crowded labels slide sideways, and drop a row only if they'd run off the end. An unloaded bar is drawn small.
- **No emoji, ever:** `src/noEmoji.test.ts` fails CI (and so blocks deploys) if an emoji appears in source, data or docs. `installEmojiGuard()` (`src/lib/noEmoji.ts`) strips emoji from anything rendered at runtime, including typed text, and CSS asks for text glyphs. Use the SVG icons in `components/icons.tsx` instead.
- **"Last done"** counts calendar days ("Today", "Yesterday", "12 days ago") from the most recent finished workout started from that template.

## Progress & motivation (as implemented)

**Shared definitions**
- **Working sets** are completed normal, failure and drop sets. Warm-ups count only when *Count warm-ups in stats* is on.
- **Muscles:** chest, front/side/rear delts, lats, upper back, traps, lower back, biceps, triceps, forearms, abs, obliques, quads, hamstrings, glutes, adductors, abductors, calves. Every built-in exercise has primary and secondary tags (`src/db/seedMuscles.ts`). Custom exercises need a primary muscle when created or edited. Custom exercises made before this update have no tags; the Workout tab offers a one-time **Tag your custom exercises** card until they're tagged or you dismiss it. Exercises created from the picker's "Create …" shortcut are untagged too and show up in that card.
- **Rep ranges:** big barbell compounds (squat, bench, deadlift and RDL variations, overhead/push press, barbell rows, hip thrust, good morning) 5–8; isolation and cable exercises (curls, raises, flyes, extensions, pushdowns, face pulls, shrugs…) 10–15; other weighted exercises 8–12; reps-only, duration, distance, Olympic lifts and cardio have none. The default is a rule, not stored, so an exercise stores a range only when you change it (`null` = "No rep range"). Templates can override it per exercise (Template editor → *Rep range*).

**1. Progression hints** (`domain/progression.ts`)
- Range = template override → exercise → none. The workout's ⋯ menu shows **Rep range: 8–12**; saving updates the exercise default, and also the template's override if the template has one (so what you set is what you get).
- Decided from the sessions PREVIOUS draws from (same gym preference), using completed **normal and failure** sets. Drop sets and warm-ups are ignored here, because a drop set is lighter by design and would block "same weight".
  - **Increase:** every set reached the top of the range at one weight → `↑ Try last + step × min`.
  - **Consider lighter:** the last two sessions both had every set below the minimum, at the same weight → `↓ Consider last − step`, rounded to the step.
  - **Hold:** otherwise, if at least one set was in range → `→ Stay at W, aim for N+ reps`, where W is the heaviest in-range weight and N is the weakest set at that weight + 1 (capped at the top of the range): double progression needs every set to reach the top.
  - Nothing without a range, history, or a weight-based tracking type. For assisted exercises "increase" means less assistance (never below 0).
- Tapping the chip writes the weight into the exercise's not-yet-completed normal/failure sets (real values, not placeholders). Nothing changes automatically. Hints show only during a live workout, and can be turned off in Settings.

**2. Weekly sets per muscle** (`domain/muscles.ts`)
- Muscles are tracked by head where it matters: upper, mid and lower chest; biceps long head, short head and brachialis; triceps long head and lateral head (the lateral head stands in for the lateral and medial heads, which work together). Built-in exercises are tagged by which head they favour (e.g. incline press: upper chest; incline curl: biceps long head; preacher curl: short head; overhead extension: triceps long head; pushdown: lateral head). Older tags (`chest`, `biceps`, `triceps`) upgrade on load: built-ins get the current tags, custom exercises get every part, and per-muscle targets apply to each part (`LEGACY_MUSCLES` in `domain/types.ts`).
- +1 per working set for each primary muscle, +0.5 for each secondary. Weeks run Monday 00:00 to Monday 00:00 local time. Cardio exercises are tagged (for the recency map) but don't add weekly sets.
- Status against the target: under (< min), in range, over (> max). Target is global in Settings (default 10–20) with optional per-muscle overrides.
- Workout tab → **This week** (top 6, "Show all", untrained muscles collapsed). History → **Muscles** has the full list with < > week navigation; tapping a muscle shows its 12-week trend.

**3. Weight steps** (`domain/weightSteps.ts`)
- kg: Dumbbell 2 · Barbell / Smith 2.5 · Machine / Cable 5 · Kettlebell 4 · others 2.5. lb: Dumbbell 5 · Barbell / Smith 5 · Machine / Cable 10 · Kettlebell 9 · others 5. All editable in Settings → *Weight steps*.
- Per exercise: ⋯ menu → **Weight step** (e.g. a plate-loaded leg press at 2.5 kg). Effective step = `exercise.weightStepKg ?? settings.weightStepsKg[equipment]`, used by the ± stepper, hints and rounding.
- Migration: the old single *Weight increment* becomes the Barbell and Smith Machine step if it had been changed from its default (2.5 kg / 5 lb); otherwise every step gets its default.

**4. Gyms**
- The pin control at the top of the Workout tab picks the current gym (or **Add your gym**; everything works without one). New workouts are tagged with it; the active workout header shows the gym and tapping it changes it for that workout only (including "No gym").
- **PREVIOUS** (and progression hints) use the most recent session at the workout's gym. If there is none, they fall back to the most recent session anywhere, and the PREVIOUS header says **other gym** when that session was at a different gym. Gym-less workouts count as "anywhere" and aren't flagged, because it's unknown where they happened.
- **Adjusted ghosts** (gym calibration, v2): in that "other gym" case, for weight & reps exercises on Machine, Cable or Smith Machine, the ghost weights (and the hint) are converted with the factor between the two gyms when one is known (learned and confident, or set by hand from the exercise ⋯ menu → Gym difference), rounded to the step. PREVIOUS still shows what was lifted, with a small mark; tapping it explains the conversion. The PREVIOUS rule itself is unchanged.
- BEST, PRs, plateaus and recaps stay global. The exercise **Records** tab has an optional gym filter. History cards and workout details show the gym. Deleting a gym keeps its workouts (they become gym-less). Gyms are included in JSON backups.

**5. Plateaus** (`domain/plateau.ts`)
- Plateaued = at least 4 sessions in the last 6 weeks, no new best set (weight-priority rule) and no new best e1RM within those 6 weeks, and the latest session within 14 days. With no history before the window, its first session is the baseline.
- Shown as **Plateau · N weeks** on the exercise card (N = weeks since the last record, at least 6) and in a Workout-tab card. Tapping opens ideas; **Dismiss for 4 weeks** snoozes it. A record set in the current workout hides the tag immediately; the alert clears for good once a new best or e1RM is in history.

**6. PR moments**
- Completing a set that sets any PR (existing detection) fires a short confetti burst and one toast listing every record that set broke, e.g. *New PR · Bench Press (Barbell) · 100 kg × 5 (was 97.5 kg × 5)*. With *prefers-reduced-motion* only the toast shows; with *Celebrations* off, neither. No vibration for PRs (the existing set-completion tick is unchanged).
- **PR history table** (`personalRecords` store): one row per exercise and kind (best set / e1RM / volume) per workout, holding the best value reached in that workout and the record that stood before it (no previous = first ever). So three best-set PRs in one session become one row: first record → final value. Rows are added on finish, and the whole table is rebuilt by replaying history when a past workout is edited or deleted, on import, when demo data is loaded or cleared, when *Count warm-ups in stats* changes, and during the v3 migration.
- The finish summary lists each PR as old → new. **History → Trophies** shows the table newest first by month, filterable by exercise and body part, with "N PRs this year"; tapping one opens its workout.

**7. Volume comparisons** (`domain/volumeComparison.ts`, `data/volumeComparisons.ts`)
- Volume = weight × reps over working sets of weight and weighted-bodyweight exercises (added weight only), the same number as the summary's Volume.
- Picker: items the volume fits 1–20 times; ranked by how nicely the count rounds (halves below 10, whole numbers from 10); random among the top 5; never one of the last 5 used. Nothing fits → the closest item with a decimal ("0.4 blue whales"). The pick is stored on the workout (`volumeComparisonId`), so re-opening shows the same item; the count follows the workout's volume if you edit it.
- 103 items from bowling balls to the Great Pyramid, spread evenly across ≤100 kg, 100 kg–1 t, 1–10 t, 10–100 t and 100 t+. Weights are approximate, shown as "approx.". Recaps and the lifetime line use a deterministic pick, so they don't change between visits.

**8. Recaps** (`domain/recap.ts`)
- Every number comes absolute and relative, each compared with the previous period of the same length (a month or year in progress, "so far", compares with the same days of the month or year before). Changes are shown as ▲/▼ %; for session length, exercises per session and reps per set the change is grey, because neither direction is better.
  - **Highlights** (intro card): up to 5 auto-picked facts, best first. Rankings against every other month (or year) with data ("Highest volume per session of any month", "2nd-most workouts of your 15 months", needing 3+ periods, ranks 2 and 3 needing 5+); changes of 10%+ vs the previous period and 15%+ vs your average; "stronger on 6 of 8 lifts"; all-time-best e1RMs on 2+ lifts; trained every week; 2+ new exercises. At most one is a decline. A period in progress only competes on rates, and months with fewer than 3 workouts are left out of per-session rankings.
  - **Per session, per week:** volume, sets, reps, exercises and minutes per session; workouts, sets and volume per week (period length ÷ 7, at least one week); reps per set, average weight per rep (volume ÷ reps of loaded sets) and volume per minute. Months add your 6-month average (the up to 6 earlier months with workouts, once there are 2).
  - **Strength:** every weighted lift in the period with sessions, heaviest set and best e1RM vs the previous period (or the last session before it if skipped), marked *All-time best* when it beats everything before; up / steady (within ±1%) / down counts and the median change.
  - **Totals:** workouts, training days, time, volume, sets, reps and PRs, with the silly volume comparison.
  - **Records:** PRs by kind (best set, e1RM, session volume), exercises with a PR, biggest e1RM jump, heaviest set (weight & reps), exercises done for the first time ever.
  - **Consistency:** workouts per week (months) or per month (years); weeks trained, longest streak, training days, average gap and longest break between training days. A Monday–Sunday week belongs to the month holding its Thursday (the ISO rule); the odd days before the first and after the last week join their neighbour, so there are no one-day weeks. The week in progress counts once it's trained or over.
  - **Balance:** share of weighted sets (primary + ½ secondary) by body part with the change in points, push : pull and upper : lower ratios, and the muscles furthest below (or above) their weekly target.
  - **Effort:** weighted sets by rep range (1–5, 6–12, 13+) with the change in points, failure, drop and warm-up sets, average RPE when logged, and average intensity when any workout was rated.
  - **Intensity** (only when at least one workout in the period was rated; `IntensityStats` in `domain/recap.ts`): two story cards.
    - *Intensity:* the average rating, big, with its word ("7.5 /10 · Hard"), the change in points vs the previous period, how many workouts were rated, the split into easy (1–4), moderate (5–7) and hard (8–10) sessions, and the hardest and easiest session (ties go to the most recent).
    - *Intensity patterns:* average by day of the week, by week (months) or month (years), and for months the 12 months ending with it; then up to 4 plain sentences, each only when there's a real difference: hardest vs easiest weekday (0.5+ apart), toughest vs gentlest workout name (rated twice or more), morning vs afternoon vs evening, PR days vs the rest (0.3+ apart), and what sessions rated above your average had in common (% more or less volume per session and length).
    - Elsewhere: a highlight on the intro card when the average moved 0.8+ points vs the previous period (3+ rated in both; never counted as the one allowed decline); an *Intensity* row in the Per session table (change in points, grey); *Average intensity* on the Effort card; *Toughest day* on Habits; *Intensity* in the summary card's moments; and two lifter types, **The Redliner** (average 8.3+, 4+ rated) and **The Smooth Operator** (average 4.5 or less, 4+ rated).
  - **Habits:** most-trained exercise and muscle, favourite weekday and time of day (morning < 12:00 ≤ afternoon < 17:00 ≤ evening) with the usual start time, longest session, top gym (only if more than one was used), toughest day by average intensity (when 2+ weekdays have ratings). Then the muscle map.
  - Years add month by month (volume bars with workouts per month, best month), top 5 exercises, total PRs, "you vs a year ago" (best e1RM up to the period's end vs 12 months earlier) for the top 5 weighted lifts, and the lifetime line.
  - **Story cards** (`lib/recapDisplay.ts`): the recap reads like a year-end "wrapped" story, each card in its own bold palette (`.wrap-*` themes in `styles/tokens.css` re-point the regular colour variables, so badges, bars and the muscle map follow). "You showed up N times" (hours, with a movies-worth line), "Together, you moved" (volume and the comparison), your top 5 lifts by sets, "You're a Monday person" on Habits, **lifter type** and a closing summary card (lifter type, top lifts, top muscle, workouts, hours, volume, PRs). The lifter type is the strongest of: The Metronome (every week trained), The Record Breaker (PRs ≥ workouts, at least 5), The Powerhouse (40%+ sets at 1–5 reps), The Pump Chaser (35%+ at 13+), The Leg Day Loyalist (35%+ of sets on legs), The Upper-Body Specialist (upper : lower ≥ 3.5), The Volume Machine (22+ sets per session), The Explorer (4+ new exercises), The Early Bird / Night Owl (usual start before 8 am / after 8 pm), The Balanced Builder (push : pull 0.85–1.18), The Redliner / The Smooth Operator (average intensity 8.3+ / 4.5 or less), else The Steady Grinder. Deterministic, so a recap keeps its type.
  - **Trends:** the 12 months ending with the period: best estimated 1RM per month for the period's top lifts (small line charts; a month without the lift is a gap, bridged with a dashed line) and average weekly sets per month for the 6 most-trained muscles against their target band.
- Time counts each workout's real length: a workout finished more than an hour after its last checked-off set ends 1 minute after that set (`domain/duration.ts`), so one left open overnight doesn't add a day of training.
- Workout tab: the previous month's card all month (if it had workouts) until dismissed; from 1 December "Your YEAR so far"; in January the previous year's full recap. History → **Recaps** lists every month and year with data; each month shows its workouts and volume with the change vs the month before (for the month in progress, vs the same days). **Share full recap** stacks every card into one tall poster (Jim logo, all cards, "Made with Jim") and exports it as a single PNG; **Share this card** exports just the visible card. Both use the native share sheet where supported, otherwise a download, offline. The poster's pixel ratio drops as needed to stay inside mobile canvas limits (about 16.7M pixels, 16,000 px a side).
- **Calendar** (History → Last 3 weeks → full calendar, `components/Calendar.tsx`): one grid per month, oldest at the top and the current month at the bottom (October, then November, then December); it opens scrolled to the current month, and you scroll up for older ones. Orange squares are workout days, grey are rest days, dashed are still to come. Tapping a day opens its workout, or a list when there were several.
- **Day notes** (`domain/dayNotes.ts`, `components/useDayRangeDrag.ts`, `components/DayNoteSheet.tsx`): on the calendar, drag across days to note why you missed them (with a mouse just drag; on a phone hold a day for a moment, then drag, so normal swipes still scroll, and the page scrolls itself near the top and bottom edges). The days light up blue as you go; letting go opens a sheet with From/To dates, the note and quick picks (Sick, Injured, Travelling, Holiday, Busy at work, Planned rest). The note icon in the header adds one without dragging. Noted days are tinted blue with an underline (here and in History's last 3 weeks), and each month lists its notes under the grid; tap one, or a noted day, to edit or delete it (with undo). Notes are stored in `meta.dayNotes` as local YYYY-MM-DD ranges and are included in JSON backups (merge adds new ones; malformed ones are skipped on import).

**Trend lines** (`domain/trends.ts`, `components/Trend.tsx`)
- Every exercise page has a "last 12 months" card above the tabs: best estimated 1RM per calendar month (best reps, longest time or distance for unweighted lifts; least assistance for assisted ones), the latest month's value, and the change from the first month with data to the latest.
- History → Muscles adds **Weekly sets, last 12 months**: each trained muscle's average sets per week in each month against its target band, busiest first (top 8, then Show all). A month's average divides its sets by its weeks; the month in progress counts only the days so far, and the first month counts from the week of your first workout. Tapping a muscle (here or in the weekly list) opens its trend with a 12 weeks / 12 months switch.
- Recaps carry the same charts (see Recaps). Charts are plain SVG so they export cleanly in shared images.

**9. Muscle map** (`components/MuscleMap.tsx`)
- Inline SVG, front and back, one `<path>` per muscle side with `id` (e.g. `front-chest-l`) and `data-muscle`; shading from `--heat-0…4`. Placeholder artwork — replace the shapes freely.
- **Volume:** level 0 none, 1 under half the minimum, 2 under the minimum, 3 in range, 4 over the maximum, using average sets per week for longer periods (weeks elapsed so far for the current week/month). **Recency:** 0–2 days, 3–5, 6–9, 10+, never.
- History → Muscles: period chips (this week, **since last break**, last 4 weeks, this month, pick a month) and a Volume/Recency toggle; tap a muscle for sets (primary vs secondary), days since last trained and the exercises that hit it. Workout details show a small map for that workout, where one session counts as half a week against the weekly target.

**Demo data** (Settings → Developer): ~14 months of push/pull/legs at two demo gyms, tagged `demo: true` (workouts and gyms). Most demo workouts carry an intensity rating (leg days hardest, pull days easiest, Mondays a point harder, the hotel gym two points easier), drawn from a separate seeded generator so ratings don't change any other demo value. It's built so the bench press has an "↑ Try" hint, lateral raises a "↓ Consider" hint, the overhead press is plateaued, and the leg press, seated row and lat pulldown read about 15% heavier at the hotel gym. v2 adds a bodyweight log, plates and bars per demo gym, left and right sets on One Arm Row and Bulgarian Split Squat, three breaks with day notes (work trip, sick, holiday) and their comebacks, and some weaker early-morning Fridays, so every v2 feature has something to show (see the comment above `generateDemoData` in `domain/demo.ts`). Demo workouts count in stats until cleared. **Clear demo data** deletes only tagged rows (including demo bodyweight, day notes and gym differences on or against demo gyms); real workouts that were tagged with a demo gym just lose the gym.

**Database v4 to v6** (v2 features): v4 adds the `bodyweight` store, v5 gives every gym a plate and bar inventory (from the global bar weight and unit), v6 adds `calibrationOverrides`. All additive; `src/db/db.migration.test.ts` opens databases from every earlier version and checks nothing is lost.

**Database v3 migration** (`src/db/db.ts`): adds the `gyms` and `personalRecords` stores, tags built-in exercises (custom ones stay untagged), migrates settings, and rebuilds the PR history from existing finished workouts. Existing workouts, templates, folders and meta rows are kept unchanged and get no gym. Tested in `db.migration.test.ts` (v1 → v3 and v2 → v3 with sample data).

## Jim v2 features (as implemented)

The plan is `docs/feature-plan.md`; `docs/PROGRESS.md` has the decisions log and a code map with every file. New features read the existing rules (PREVIOUS, BEST, PRs, e1RM, working sets, volume, recaps) and never change them. Everything new is off or quiet unless the plan says otherwise, and nothing heavy runs on the active-workout screen's render path.

- **Analysis rules** (`lib/analysis/`, thresholds in `config.ts`): *performance sets* are completed normal or failure sets of 1 to 12 reps with a positive effective load (bodyweight lifts use the logged bodyweight within 14 days, else they're skipped). A lift whose median working reps is above 12 is *unreliable* and left out of e1RM-based insights, by name. A session more than 1.4× or under 0.6× its neighbours' median is a likely typo: left out and listed with a link. Every shown number passes runtime invariants (e1RM ≥ every load it came from, shares in [0, 1], plausible rates, cited evidence exists); a failure hides the item and goes to the error log. Demo and real data are never mixed. Random parts are seeded, so results don't change between opens.
- **Left and right** (`domain/unilateral.ts`): per exercise (⋯ → Track left and right). A set's `reps` is always the weaker side, so volume, BEST, PRs and e1RM use it. Distance exercises can't track sides.
- **Bodyweight** (`domain/bodyweight.ts`, Settings → Bodyweight, optional tile): one entry per day. Used for relative strength and for the load of bodyweight lifts in analysis only; volume and PRs are unchanged.
- **Gym calibration** (`lib/analysis/calibration.ts`): for weight & reps on Machine, Cable and Smith Machine, compares sessions at two gyms within 28 days of each other (at least 3 pairs, a small standard error) to learn "reads 15% heavier"; otherwise "still learning". Manual differences override it. Shown on the exercise page (Records → Gyms) and as adjusted ghosts (see Gyms).
- **Comeback cues** (`lib/analysis/comeback.ts`): a break is 10+ days without training (21+ for a single lift). The suggested restart uses your own past comebacks when there are enough, else defaults by length (95% / 90% / 80% / 70%), 5 points lower when sick or injured is the day-note category covering most days of the break. Never writes weights by itself: Apply scales the ghosts, Not today hides it.
- **Race your last session** (`domain/race.ts`, off by default): compares matched sets with the last workout from the same template (or the one repeated) by volume; skipped exercises and extra sets don't count either way.
- **What works for you** (`lib/analysis/insights.ts`, History → What works for you): four kinds (set ranges per muscle, rep ranges per lift, good-day conditions, comeback history). Candidates pass gates G1 to G8 (enough data, permutation test with the best-of-bins choice accounted for, Benjamini–Hochberg at q = 0.10, minimum effect, replication across halves, leave-one-out, plausibility, invariants). Runs in a Web Worker, cached by data version. Validated by a synthetic-history harness (`npm run test:harness`) and a golden file over the demo data.
- **Error log** (`lib/errorLog.ts`, Settings → App → Error log): the last 50 errors and failed checks, scrubbed of personal text, kept on the device. Share or copy a report; nothing is sent automatically.

## Decisions & assumptions

Where the brief didn't specify something, I followed Strong/Hevy:

- **Repo & hosting:** this folder had no remote, and the GitHub account had no `workout-tracker` repo. On request, a new **public** repo `WillowLC/workout-tracker` was created, so hosting is **GitHub Pages**.
- **First-ever sets are PRs.** The first time you log an exercise, your first set is a best-set PR, and so is any later set that beats it. Est. 1RM and volume PRs start from the next session, once there's a baseline.
- **Post-workout quotes and facts** come from a list of 100+ entries in `src/domain/inspiration.ts`. They are drawn from a shuffle bag saved on the device, so none repeats until you've seen them all.
- **Rep maxes** (Records tab) are the heaviest weight lifted for *at least* N reps. For example, 100×5 counts as a 3-rep max of 100.
- **Volume** in workout totals is weight×reps, counting only weight and weighted-bodyweight exercises. For an exercise's own "session volume" record:
  - assisted and reps-only exercises use total reps
  - duration exercises use total seconds
  - distance exercises use total distance
- **Assisted weight** is stored as a positive number of kg of assistance and shown with a minus sign (`-20 kg × 8`).
- **Time input** fills from the right like a stopwatch: typing `130` gives 1:30 and `3000` gives 30:00. Typing `m:ss` also works. **Distance** is entered in km and stored in metres.
- **The pound setting** uses a 45 lb bar and the lb weight steps (below). Switching units resets the bar weight and all weight steps to that unit's defaults. Weights are always stored in kg and converted only when displayed or typed in.
- **Finishing a workout:**
  - Unchecked sets that have values trigger a prompt: *Complete them* or *Discard them*.
  - Empty unchecked sets are always dropped, and so are exercises with no completed sets.
  - A workout with no completed sets can't be saved.
- **Replace exercise** keeps the number and types of sets but clears their values, because the old values belonged to the other exercise.
- **Undo** (after deleting a set, exercise, workout or template) restores the state from just before the delete. The toast stays for 5 seconds.
- **Moving to the next set** highlights the row and scrolls it into view. It doesn't open the keyboard.
- **Editing a past workout:** only checked-off sets are kept. The duration can be edited; it starts at the trimmed length (see Recaps), so saving fixes a workout that was left open.
- **Since last break** (History → Muscles, `trainingRun` in `domain/muscles.ts`): every workout in the latest run of consecutive training days, back to the most recent rest day (a calendar day with no finished workout), whether that's 1 workout or 100. Today only counts as a rest day once it's over, so the morning after training the run still holds. If you've rested since, it shows that last run and says so. A line under the chips gives the span ("5 workouts over 4 days in a row, Fri 4 Dec – Mon 7 Dec. No rest day since."). The map averages sets per week over the run as for any other period.
- **Forgotten workouts:** a workout with no checked-off set for 3 hours counts as left open (`staleWorkout` in `domain/duration.ts`). The resume bar says *Left open? Tap to finish it*, and opening the workout asks *Forgot to finish?*: **Finish at** (1 minute after the last set, unchecked sets dropped), **Log missed sets, then finish**, **Discard workout**, or **Keep going** (asks again next session).
  - **Log missed sets, then finish** puts the workout in *catching up* mode (`Workout.backfillFrom`, saved, so it survives a reload): a banner explains it, and every set you check off from then on is stamped 2 minutes after the latest set so far (`backfillTime`), as if you'd done it right after the last one you logged. The header timer shows the length the workout will be saved with. **Finish** ends it 1 minute after the last set (`backfillFinishAt`); *Complete them* on unchecked sets with values stamps those 2 minutes apart too, in workout order (`completePendingSets` in `domain/workoutOps.ts`). So a workout whose last logged set was at 18:00, with two sets caught up the next morning, is saved as ending at 18:05. **Use real time instead** leaves catching-up mode. The flag is removed when the workout is saved. Starting a new workout from the Workout tab offers **Finish it then and start new**. Records and PRs are recalculated automatically: BEST and live PR badges are derived from history, and the stored PR history table is rebuilt whenever a past workout is edited or deleted.
- **Built-in exercises** can't be renamed, deleted or archived, but you can give them a note. Custom exercises can be edited and archived; archiving keeps their history. Creating an exercise from the picker's "Create …" shortcut uses Other / Other / weight & reps, which you can change later in Exercises.
- **The library** is seeded with about 240 exercises. Seeded exercises have stable IDs (`seed-bench-press-barbell`), so re-seeding after an update only adds new ones and never overwrites your notes.
- **Backups** (`domain/backup.ts`, `lib/backupActions.ts`): the JSON backup holds everything needed to carry on identically on a new device:
  - every exercise (built-in ones too, with your notes, rep ranges, weight steps, cable heights and muscle tags), every workout (including the one in progress, its intensity, gym, notes, set times and catch-up state), templates, folders and their schedules, gyms (with their plates and bars), calendar day notes and settings; and from v2 the bodyweight log, manual gym differences, hidden insights (in `appState`), left and right reps or seconds on sets, per-exercise rest times and side tracking, and a workout's comeback choice and the workout it repeats;
  - app state (`appState`): the post-workout quote shuffle bag and last quote, plateau snoozes, dismissed recap cards, recently used volume comparisons, and the dismissed "Tag your custom exercises" card.
  - Left out on purpose: the PR history (rebuilt from the workouts on import, and identical, since its IDs are derived), device-only rows (storage permission, install hint, backup reminder timing) and cached exercise photos (downloaded again).
  - *Replace* wipes the current data first and restores all of the above; the backup counts as your last backup, so the reminder doesn't nag straight away. *Merge* only adds items whose IDs aren't already present, keeps both sides' dismissals and the later of each plateau snooze. Malformed calendar notes and app-state fields are dropped on import instead of failing it. `src/store/backupRoundTrip.test.ts` exports a full data set (demo data plus every kind of user data), restores it onto an empty database and checks that every piece comes back identical.
  - The CSV has one row per set, with weight in your chosen unit. New columns only ever go at the end (Workout Intensity, then Reps Left, Reps Right, Seconds Left, Seconds Right), so Strong-style column order is kept. Bodyweight has its own CSV (Settings → Export bodyweight CSV).
  - An old backup (`src/test/fixtures/backup-pre-v2.json`, frozen) is tested to import cleanly in both modes after every change.
  - Never in backups: the error log and the running rest timer (device-only, localStorage). Derived data (PR table, gym factors, comeback history, insights) is rebuilt from the workouts.
- **Exercise guides and photos:** every built-in exercise has original how-to steps, form cues and common mistakes, written for Jim (`src/db/guides/`). Strong's own photos, videos and text are copyrighted, so they aren't used. Every exercise has photos. Most (and the muscle data) come from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), which is public domain. The rest are openly licensed photos from Wikimedia Commons, Flickr (found via Openverse) and wger.de, credited with author and license on the exercise's About tab, or close free-exercise-db stand-ins; when a photo shows a similar movement (for example the dumbbell version), the About tab says so. Extra photos are listed in `scripts/exercise-media-extra.json`. Thumbnails are bundled for offline use; full photos are cached the first time you open an exercise. To change a mapping, edit `scripts/exercise-media-map.json` and run `npm run media` (macOS, uses `sips` to resize).
- **Storage:** at startup the app calls `navigator.storage.persist()`, and Settings shows whether it was granted.
- **Icons** use the Jim wordmark (dumbbell as the "i"). `npm run icons` regenerates them from `scripts/jim-logo.json`.
- **About, legal and licences:** Settings → About Jim has the privacy policy, terms of use, health and safety notice (texts in `src/legal/documents.ts`, dated by `LEGAL_UPDATED`), Credits and licences, and Report a problem. The privacy policy describes Jim as it is: no accounts, no analytics, data only on the device, nothing sent unless the user exports a file or shares a report. If that ever changes, the texts change first. Credits list every credited exercise photo (from `exerciseMedia.generated.json`), the Space Grotesk OFL text and the full licence of every open-source package that ships, from `src/data/licenses.generated.json`. `npm run build` regenerates that file (`npm run licenses`), and `src/data/licenses.test.ts` fails if it no longer matches `package-lock.json`. The code itself is all rights reserved (`LICENSE`, `"license": "UNLICENSED"`). The legal texts have not been reviewed by a lawyer yet.
