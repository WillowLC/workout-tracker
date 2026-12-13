# Jim v2: feature plan for Claude Code

You are working on **Jim**, a local-first workout tracker PWA (React + TypeScript, Tailwind, CSS variable tokens, IndexedDB, no backend). The author uses it every week with **real training history**, so correctness and data safety come before everything else.

This plan adds these features, and nothing else:

1. **What works for you**: personal training insights built on solid, checked maths (set ranges per muscle, rep-range payoff, good-day conditions, comeback history).
2. **Gym calibration**: learns how a machine at one gym compares with the same exercise at another, and converts ghost weights.
3. **Comeback cues**: after a break, suggests starting weights and tracks how fast you get back to where you were.
4. **Race your last session** (optional, off by default): a running comparison with the last time you did this workout, to encourage progressive overload.
5. **Things users expect**: optional rest timer, bodyweight log, left/right (unilateral) tracking, plate and bar inventory per gym, warm-up set generator, local error log with a shareable report.

There is also a prerequisite: **find and fix an e1RM bug**. The author saw a side-delt (lateral raise) e1RM that was *lower than a weight they lift for 30 reps*. Nothing that builds on e1RM starts until this is fixed and guarded by tests.

Do not add features beyond this list. If you think something else is needed, write it under "Open questions" in `docs/PROGRESS.md` and don't build it.

---

## How this plan is run (read every session)

The work spans many sessions. Each session:

1. Read **docs/PROGRESS.md** first. Then read the **Ground rules**, **Shared definitions** and **Session protocol** in this file, plus the section for the phase you're about to do. You don't need to reread every other phase each time.
2. Do **exactly one phase**, or one part of a phase marked "Part A / Part B". **Never start the next phase in the same session**, even if you have room left.
3. **Stop early** at the next clean checkpoint if any of these happen:
   - your context has been compacted or summarised;
   - you estimate you're past about 60% of your context window;
   - the phase turns out much bigger than described.
   Stopping early is fine. Running out of context mid-change is not.
4. A **clean checkpoint** means: typecheck, lint, tests and build all pass; work is committed on the feature branch; `docs/PROGRESS.md` is updated. Never stop with a broken build. If you're mid-change and can't finish the smallest coherent unit, revert that unit (git) and describe it in PROGRESS as "not started, here's the plan".
5. Finish every session with the **handoff** (see "Session protocol").

---

## Ground rules

**Data safety**
- Work on a branch `feature/jim-v2` (create it in Phase 0). Commit at each checkpoint with a clear message. **Do not push, merge or deploy.** The live app on GitHub Pages holds the author's real data; deploying is their decision.
- IndexedDB changes are **additive** only: new stores and new optional fields, with a version bump and a migration. Never rename or drop existing fields. Every migration gets a test that opens a database created with the previous schema and checks that nothing was lost.
- **Backups:** every new piece of user data goes into the JSON backup and its import, in both Merge and Replace modes. Keep a fixture of a backup in the *current* (pre-v2) format and test that it still imports cleanly after every phase. Add new CSV columns at the end only, so Strong-style column order is preserved.
- Derived data (insights, calibration factors, comeback history) is **computed from history, not stored**, like the PR table. Store only what the user chose (manual overrides, hidden items, settings).

**Don't change** (from the design brief, §10): how PREVIOUS is matched to sets, the BEST rule, PR detection, the e1RM formula (except to fix the Phase 0 bug, documented), superset order, set-type numbering, what counts as a working set, and the recap maths. New features read these; they don't alter them. Existing volume and PR numbers must not change because of new features.

**Platform and design constraints** (see `docs/design-brief.md` §2):
- Mobile first: 390 × 844 design, works from 360 px up to the ~672 px desktop column. Tap targets ≥ 44 px. Light and dark mode. Visible focus states. Contrast ≥ 4.5:1 (3:1 for large numbers and icons). Nothing depends on hover. Respect safe areas.
- **No emoji anywhere** (UI, data, docs, tests, commit messages). New icons are single-colour SVG line icons in `src/components/icons.tsx` style: 24 px grid, 1.8 stroke, `currentColor`.
- Colours, radii and fonts come from tokens (`src/styles/tokens.css` and the Tailwind mapping). Never hard-code colours.
- Respect reduce-motion. Logging screens get only subtle motion.
- Never tell things apart by colour alone. Use text or icons as well.
- Everything works offline. No network calls, analytics or third-party services.

**The active-workout screen must never get slower or busier.** Heavy computation (insights, calibration, comeback history) never runs in that screen's render path. Memoise derived results by a data version (something that changes on every write) and compute lazily or idle (`requestIdleCallback`, or a Web Worker if the codebase already has one). Anything new on that screen is small, quiet, and switchable where this plan says so.

**Quality bar for every phase (definition of done)**
- Unit tests for all new logic. Maths gets reference tests too (see Shared definitions).
- Backup round-trip test covers the new data. The old-backup fixture still imports.
- **Demo data** ("Load demo data") is extended so the feature can be seen with realistic data. "Clear demo data" still removes all of it, including new kinds of data.
- **Component gallery** (`/dev/components`) shows new components in all their states.
- Long names, number widths (2.5, 317.5, 1:02:05, 1.24M kg), kg and lb, sparse data and empty states all handled. Every empty state says what to do next.
- Typecheck, lint, tests and build pass.

**When something in this plan doesn't fit the code** (names differ, a rule lives elsewhere, a field already exists): adapt to the code, choose the least surprising option, and record it in the PROGRESS decisions log. Ask the author only for genuine product decisions.

---

## Shared definitions (all features use these)

Put these in one analysis module, e.g. `src/lib/analysis/`; adapt the path to the codebase. Every threshold below lives in **one config file** (e.g. `src/lib/analysis/config.ts`) so it can be tuned without touching the logic.

### Sets and loads
- **Working set:** whatever the app already counts as working. Don't redefine it.
- **Performance set:** a completed working set of type normal or failure (not warm-up, not drop), with reps from 1 to `E1RM_MAX_REPS` (default 12) and an *effective load* > 0.
- **Effective load**, always in kg internally:
  - weight & reps: the weight;
  - weighted bodyweight: bodyweight on that date + added weight;
  - assisted bodyweight: bodyweight on that date − assistance;
  - reps only, duration, distance: none, so not used in e1RM-based analysis.
  - "Bodyweight on that date" comes from the bodyweight log (Phase 3): the nearest entry within `BW_MAX_GAP_DAYS` (default 14). If there's no entry, the set has no effective load and is skipped.
- **Unilateral sets** (Phase 5) use the canonical reps, which is the weaker side.
- **Session performance** for a lift = the highest e1RM among that session's performance sets, using the app's existing e1RM function.
- **Reliable lift:** a lift whose median working-set reps over the analysis period is ≤ `E1RM_MAX_REPS`. Lifts trained mostly in high reps (like 30-rep lateral raises) are **left out of e1RM-based insights**, and the UI says so plainly. This is the direct lesson from the Phase 0 bug.
- **Gym adjustment:** for exercises with a *confident* gym calibration (Phase 7), session performance is converted to the reference gym before analysis. Without a confident calibration, machine and cable exercises are analysed using reference-gym sessions only.
- Dates use **local calendar days**, as elsewhere in the app. Demo data is excluded from analysis of real data, and vice versa, the same way the app already separates them.

### Statistics toolkit
Pure TypeScript with no runtime dependencies:
- median, quantiles, MAD (scaled ×1.4826);
- **Theil–Sen slope** (median of pairwise slopes);
- Spearman rank correlation;
- **seeded PRNG** (e.g. mulberry32), so results are deterministic and don't flicker between opens;
- **bootstrap CI** for a difference of medians (default 2,000 resamples, 90% interval);
- **permutation test**, with optional strata so labels are shuffled only within each stratum. When the statistic picks the best of several bins, the same "best of" is recomputed inside every permutation, so choosing the best bin is accounted for;
- **Benjamini–Hochberg** FDR adjustment.

**Testing the toolkit:** each function is checked against hand-computed small examples and against a brute-force reference implementation in the test file (e.g. Theil–Sen by listing every pair). Add property-based tests with `fast-check` as a dev dependency, or your own randomised loops if you'd rather not add it.

### Data-quality filter (runs before any analysis)
- A session performance is **suspect** if it's above `SUSPECT_HIGH` (1.4×) or below `SUSPECT_LOW` (0.6×) the median of that lift's surrounding sessions. Use up to 5 sessions on each side and require at least 4 in total.
- Suspects are excluded from analysis and listed in the insights screen as "Left out: looks like a typo", linking to the workout so the author can fix it.
- Exclude non-finite values, zero or negative effective loads, and reps ≤ 0.

### Invariants (checked at runtime and in tests)
Any number shown to the user must pass these. A failure **suppresses** the item (it is never shown), and is logged to the error log (Phase 2) with enough detail to debug it.
- An e1RM is ≥ the effective load of every performance set it was computed from, in the same scope.
- The best e1RM shown for an exercise in a scope (all time, a month, a gym filter) is ≥ the heaviest effective load lifted for ≥ 1 rep in that scope (positive-load tracking types).
- Shares are within [0, 1]. Counts are non-negative integers. No NaN or Infinity.
- Rates are within plausibility bounds: progress −15% to +15% per month; good-day residuals within ±25%; calibration factors 0.5 to 2.0.
- Any session, date or set cited in an insight's evidence exists in the data and matches the cited value.

---

## Session protocol and handoff

Create `docs/PROGRESS.md` in Phase 0 with this structure and keep it current:

```md
# Jim v2 progress

## Status
| Phase | Status (not started / in progress / done) | Date | Commit |

## Commands
(install, dev, typecheck, lint, test, build: exact commands that work in this repo)

## Code map
(where things live: db schema and migrations, backup import/export, CSV, demo data,
 e1RM/PR/volume functions, PREVIOUS matching, active workout screen, SetRow,
 ExerciseCard, settings, gyms, tokens, icons, gallery, tests)

## Decisions log
- YYYY-MM-DD: decision: why

## Open questions for the author

## Last session
- Done:
- Not finished (and exact state):
- Resume exactly here:
- Gotchas for next time:

## Next prompt
(the exact text to paste into the next session)
```

**At the end of every session:**
1. Make sure you're at a clean checkpoint (see "How this plan is run").
2. Update PROGRESS: status table, decisions, open questions, the "Last session" block and the "Next prompt".
3. Print a short handoff to the author:
   - what's done;
   - anything that needs their decision;
   - anything they should test on their phone;
   - the next prompt in a code block.

The next prompt normally reads:

```
Continue the Jim v2 work. Read docs/PROGRESS.md, then in docs/feature-plan.md read
"How this plan is run", "Ground rules", "Shared definitions", "Session protocol and
handoff" and the section for Phase <N><part>. Do that phase only, following the
session protocol, and stop at a clean checkpoint.
```

---

## Phases (in order; one per session)

| # | Phase | Depends on |
|---|---|---|
| 0 | Orientation, safety net, e1RM bug | none |
| 1 | Statistics toolkit and data-quality layer | 0 |
| 2 | Error log and report | 0 |
| 3 | Bodyweight log | 0 |
| 4 | Plate and bar inventory per gym, warm-up generator | 0 |
| 5 | Unilateral (left/right) tracking | 0 |
| 6 | Rest timer (optional) | 0 |
| 7A | Gym calibration: engine | 1 |
| 7B | Gym calibration: UI and integration | 7A |
| 8 | Comeback cues | 1, 3, 7A |
| 9 | Race your last session | 7A |
| 10A | What works for you: engine part 1 + validation harness | 1, 3, 7A |
| 10B | What works for you: engine part 2 + all gates | 10A, 8 |
| 11 | What works for you: UI | 10B |
| 12 | Final QA and docs | all |

---

### Phase 0: Orientation, safety net, e1RM bug

1. Read `README.md`, `docs/design-brief.md`, `docs/product-overview.md`, `package.json` and the test setup. Skim `src/` to build the **Code map** in PROGRESS; future sessions rely on it instead of re-exploring.
2. Create the branch `feature/jim-v2`. Run install, typecheck, lint, tests and build, and record the working commands. If the baseline is red, stop and report; don't fix unrelated things without asking.
3. Create the **old-backup fixture**: export-format JSON built from demo data in the current format. Add a test that imports it in Merge and Replace modes.
4. **The e1RM bug.** The author saw a side-delt / lateral-raise e1RM lower than a weight they lift for 30 reps.
   - List every place an e1RM is computed or shown: BestLine, exercise detail 12-month card, Charts tab, Records (best est. 1RM, rep maxes), "Today's main lift" tile, recap Strength and Trends cards, monthly best e1RM, the PR table, and anything else you find.
   - Write a fixture that reproduces it. Candidate causes to check, not assumptions:
     - sets above a rep cap excluded in one scope but not another, leaving an older, lighter set as "best";
     - dumbbell or unit (lb/kg) conversion;
     - drop or warm-up sets mixed in or out;
     - per-month or per-gym scoping;
     - a cache or PR table not rebuilt;
     - assisted / negative weights;
     - rounding.
   - Find the **root cause**, fix it where it lives, and add a regression test. If the fix touches the shared e1RM or PR code, write in PROGRESS exactly what changed and whether existing PRs can shift. PRs are rebuilt from history, so say what the author will see.
   - Decide and record how to display an exercise whose best e1RM comes only from high-rep sets. Recommendation: show the estimate with a quiet "high-rep estimate" marker, or show the best set instead. **Never** show an e1RM below a weight that was actually lifted.
5. Add the **e1RM invariants** (Shared definitions) as:
   - a test helper run against every e1RM-producing function, over the demo dataset plus randomised datasets (a property test);
   - a runtime guard in display code. In development, a failure logs loudly. In production, the item falls back to showing the best set. Wire the guard into the error log once Phase 2 exists, and note that as a follow-up in PROGRESS.
6. Handoff.

### Phase 1: Statistics toolkit and data-quality layer

- Implement the toolkit, config file, effective load, performance sets, session performance, reliable-lift check, the suspect filter and the invariant checkers, all from Shared definitions.
- Bodyweight-based loads return "unknown" until Phase 3 exists. Write the code so Phase 3 only has to plug in the lookup.
- Tests: reference and brute-force checks for every statistic; determinism (same seed gives same output); suspect filter on planted typos (e.g. 1000 kg × 5 among 100 kg sessions); invariants catch planted violations.
- Add a small benchmark test: the whole toolkit over 14 months of demo data stays within a sensible budget (log the timing; aim for under ~300 ms total for an analysis run in Node).
- No UI in this phase.

### Phase 2: Error log and report

- A global error boundary, `window.onerror` and `unhandledrejection` handlers, plus a function other code calls for invariant failures.
- Keep a **ring buffer** of the last 50 entries in local storage: timestamp, message, stack, route, app version and build date, user agent, kind (crash / invariant / other). **Never include workout data**, exercise names typed by the user, or notes.
- **Crash screen:** "Something went wrong. Your data is safe on this phone." Buttons: Reload, Share report, Copy report.
- **Settings → App:** an "Error log (N)" row that opens a list with Share report, Copy and Clear.
  - Share uses the Web Share API (text or a .txt file). It falls back to copy, and to a `mailto:` using a `SUPPORT_EMAIL` constant left as a clearly marked placeholder for the author.
  - The author sees the full report text before sharing.
- The error log is not part of backups. Connect the Phase 0 runtime guard to it.
- Gallery: crash screen, empty log, log with entries.

### Phase 3: Bodyweight log

- New store `bodyweight`: `{ id, date (local), weightKg, note? }`. Added to backup, import and CSV. CSV can be a separate file, or a section in the export if that's simpler; record the choice.
- **Bodyweight screen** (reachable from Settings → Workout and from the tile below): add, edit, delete; a list newest-first; a 12-month line chart with a text equivalent; latest value and 30-day change. kg/lb follow the app unit.
- **Home tile "Bodyweight"** (small/wide): latest value, a small trend, and a Log button that opens a quick-entry sheet with a numeric keypad and today's date pre-filled.
- **Relative strength** on exercise detail for reliable weight-based lifts: best e1RM ÷ bodyweight at the time, e.g. "1.25 × bodyweight". Shown only when a bodyweight entry exists within `BW_MAX_GAP_DAYS` of that best.
- Plug bodyweight into effective load (Phase 1) so weighted and assisted bodyweight exercises get loads for analysis.
- **Do not** change existing volume, PRs or BEST for bodyweight exercises. Record in PROGRESS that counting bodyweight in volume is a separate product decision.
- Demo data: about 14 months of bodyweight entries, a few a week, with a gentle realistic drift.
- Gallery: tile states (none, one entry, many), sheet, chart with gaps.

### Phase 4: Plate and bar inventory per gym, warm-up generator

**Inventory**
- Each gym gets:
  - plate unit (kg or lb);
  - plates as `{ weight, pairs | null }`, where null means unlimited;
  - bars as `{ id, name, weightKg }` with a default bar.
- Defaults come from the existing global bar weight and standard plates:
  - kg: 25, 20, 15, 10, 5, 2.5, 1.25;
  - lb: 45, 35, 25, 10, 5, 2.5.
- Migration fills existing gyms with these defaults, so behaviour is unchanged until edited.
- Gym detail screen (from Settings → Gyms): name, plate unit, plate list with pair steppers and an "Unlimited" toggle, bars list, default bar.
- **Plate calculator** uses the current gym's inventory and a bar picker. The chosen bar is remembered per exercise per gym, like cable height.
  - Solve exactly with a small search over plate types and counts: fewest plates, heaviest inside.
  - If the target can't be made, show the nearest makeable weights below and above as tappable chips.
  - When the plate unit differs from the app unit, solve in the plate unit and show the real total in the app unit, e.g. "Loaded 225 lb = 102.1 kg".
  - Map lb plates onto the existing heat scale, heaviest = `--heat-4`.
- Tests for the solver: limited pairs, impossible targets, lb plates in a kg app, bar-only, heavy (6+ plates).

**Warm-up generator**
- Exercise ⋯ menu: **Add warm-up sets**, available when the first working set has a weight (typed or ghost).
- Schemes live in config, and the default is chosen in Settings → Workout:
  - **Standard:** bar × 10, 40% × 5, 60% × 3, 80% × 2;
  - **Short:** 50% × 5, 75% × 3.
- Rounding:
  - barbell: to loadable weights using the gym inventory and bar;
  - dumbbell or machine: to the exercise's weight step.
  - Drop steps at or below the bar (keep a single bar set), and drop duplicates after rounding.
- Inserts W sets before the first working set. If warm-ups already exist, ask "Replace existing warm-ups?" first. Undo via toast.
- Warm-ups count in stats only according to the existing "Count warm-ups in stats" setting.
- Gallery and demo data updated.

### Phase 5: Unilateral (left/right) tracking

- Exercise flag `unilateral` (default **off** for all exercises). Toggled from the exercise ⋯ menu ("Track left and right") and exercise settings; saved on the exercise.
- Set fields `repsLeft`, `repsRight` (and `durationLeft`, `durationRight` for duration exercises). Weight is shared and means weight per side / per hand.
- **Canonical `reps` = the weaker side, `min(left, right)`.** All existing logic (PREVIOUS, BEST, PRs, e1RM, volume, progression) keeps using canonical reps, so those rules don't change. Record this decision.
- SetRow shows `L` and `R` inputs in place of `REPS`.
  - Ghost values come from the previous session's sides. If the previous session wasn't tracked by side, both sides get the old reps as ghosts.
  - PreviousCell reads e.g. "20 kg × 8 / 9".
  - Check the row fits at **360 px**, including with the RPE column on. If it doesn't, find a layout that does (e.g. narrower PREVIOUS), and render it in the gallery at 360 and 390 px.
- Exercise detail: a **Left vs right** line once there are ≥ 4 side-tracked sessions, e.g. "Left 7% fewer reps over the last 8 sessions". Use totals per side at matching weights.
- Backup, import and CSV include the side fields (new CSV columns at the end).
- Demo data: two or three single-arm or single-leg exercises with a mild imbalance.

### Phase 6: Rest timer (optional)

- Setting **Rest timer**, default **off**. This feature was removed on the author's request before, so it must be fully invisible when off.
- Settings: default rest (e.g. 2:00), sound on/off (default off), auto-start when a set is checked (default on).
- Per-exercise rest override in the exercise ⋯ menu ("Rest: 2:00"). Saved on the exercise and in backups.
- Behaviour:
  - Starts when a set is checked. In a superset it starts after the last exercise of the round.
  - Stored as an **end timestamp**, not an interval, so it survives backgrounding and reloads.
  - Shown compactly in the active-workout header and in the ResumeBar on other tabs.
  - ±15 s buttons and Skip. Never blocks logging.
- At zero: vibration on Android, the existing haptic workaround on iOS, and optional sound via Web Audio, unlocked by the check tap. If the app was in the background, show how long ago it ended ("Rest ended 0:40 ago").
- Reduce-motion respected. Gallery states: running, ending, overrun, skipped.

### Phase 7A: Gym calibration engine

**Goal:** learn, per exercise, how the number on the stack at one gym compares with the same effort at another, then convert.

- **Eligible:** weight & reps exercises whose equipment is machine, cable, Smith machine, or plate-loaded / lever, using the codebase's actual equipment values. Free weights (barbell, dumbbell, kettlebell) are standard, so they're not converted. Assisted machines are excluded for now (the relationship is inverted); record this.
- **Data:** session performance per session, from performance sets with reps ≤ `CAL_MAX_REPS` (default 15). Like-for-like comparison makes the e1RM formula's high-rep error mostly cancel out.
- **Model** for exercise E: `ln(perf(s)) = f(t(s)) + o[gym(s)]`. The reference gym (most sessions of E) has `o = 0`. Fit by alternating robust estimation:
  1. Start with all offsets at 0.
  2. For each session s, compute `f_s` = the median of offset-adjusted log performance of sessions at **other** gyms within ±`CAL_WINDOW_DAYS` (default 28) of s. Skip s if fewer than 2 such sessions exist. Only count a neighbour if its median working reps is within ±4 of s's.
  3. Residual `r_s = ln(perf(s)) − f_s`. For each gym, `o_g` = median of its residuals. Re-centre so the reference gym's offset is 0.
  4. Repeat until offsets change by less than 0.001 or 6 iterations. With 3+ gyms this resolves gyms that never directly overlap, through a gym they share.
- **Factor** for converting a weight from gym X to gym Y: `exp(o_Y − o_X)`.
- **Confidence:** a gym's offset is usable only if all of these hold:
  - at least `CAL_MIN_PAIRS` (3) sessions with defined `f_s`;
  - standard error ≤ `CAL_MAX_SE` (0.04, about 4%), using `1.253 × MAD / √n`;
  - factor within 0.5 to 2.0. Outside that, flag it as "might be a different machine" and don't convert;
  - leave-one-out stable: dropping any single session moves the factor by < 5%.
  - If the factor is within ±3% of 1 and confident, call it "about the same" and don't convert.
- **Manual override** per exercise per gym: "Same as reference", "Custom: ±N%", or "Different machine: don't convert". A manual override always wins. This is the only stored calibration data (store + migration + backup).
- **Tests with synthetic data:**
  - two gyms with a planted 15% difference plus noise: the engine recovers ~15% within tolerance;
  - three gyms where A–C only connect through B;
  - a strength trend over time, which must not be mistaken for a gym difference;
  - not enough data, giving no factor;
  - a planted 2.5× difference, flagged as a different machine;
  - determinism.
- **Demo data:** make "Demo Gym 2"'s leg press, cable row and lat pulldown read ~15% heavier, so the feature can be seen. Make sure this doesn't break existing demo screens.

### Phase 7B: Gym calibration UI and integration

- **Ghost values:** when PREVIOUS for a set comes from another gym (the existing "other gym" case) and a usable factor exists:
  - ghost weight = previous weight × factor, rounded to the exercise's weight step;
  - the PREVIOUS cell still shows what was actually lifted, with the existing "other gym" label plus a small "adjusted" mark;
  - tapping it opens a sheet: "Leg press at Demo Gym 2 reads about 15% heavier than at Demo Gym Downtown (learned from 6 sessions). 40 kg there ≈ 45 kg here." The sheet carries the manual override controls.
  - **The PREVIOUS matching rule itself doesn't change.**
- **Progression hints:** if a hint's weight comes from another gym's session, convert it with the same factor. If there's no usable factor, suppress that hint rather than suggest a wrong weight.
- **Exercise detail:** a **Gyms** block (eligible exercises only) listing each gym and its status: reference / about the same / reads N% heavier or lighter / still learning (needs N more sessions) / might be a different machine. Each opens the override sheet.
- PRs, BEST and the Records gym filter are unchanged.
- **Performance:** calibration is computed off the active-workout render path and cached by data version. The active workout only does lookups.
- Gallery: every status, the sheet, and a PreviousCell with "adjusted".

### Phase 8: Comeback cues

**Detecting a break.** When a workout starts:
- `gapAll` = days since the last completed workout. A comeback session is one where `gapAll ≥ BREAK_MIN_DAYS` (default 10).
- Separately, an exercise whose own gap is ≥ `LIFT_BREAK_MIN_DAYS` (default 21) gets a per-exercise comeback hint, even if you've otherwise been training (e.g. skipping bench for a sore shoulder).
- **Reason** = the day-note category covering most of the gap, if any (sick, injured, travel, holiday, work, rest, other).

**Suggested factor**
- **Personal, preferred.** From history, for every past break ≥ `BREAK_MIN_DAYS` and every reliable lift trained in the 6 weeks before and within 3 weeks after:
  - baseline = median session performance of the lift's last 3 sessions before the break;
  - restart ratio = first session after ÷ baseline;
  - sessions to return = number of sessions until performance ≥ `BACK_TO_BASELINE` (0.97) × baseline, or "not yet".
  - Group by break length (10–20, 21–41, 42+ days) and reason group (illness/injury vs everything else).
  - Use the median restart ratio of the matching group when it has ≥ 2 breaks and ≥ 6 lift observations.
  - Word it as what the author *did*, not what they're capable of: "After breaks like this you've usually restarted around 92%."
- **Default otherwise.** A cautious table in config, clearly labelled in the UI as a cautious default:
  - 10–20 days: 95%;
  - 21–41 days: 90%;
  - 42–83 days: 80%;
  - 84+ days: 70%;
  - illness or injury: 5 points lower.
  - For injury, add one plain line: "If you're coming back from an injury, go by what your physio or doctor says."
- Suggested weight = previous working weight × factor, **rounded down** to the step or to a loadable weight (Phase 4 inventory). Reps unchanged.

**UI**
- A calm, dismissible banner at the top of the active workout: "First workout in 16 days · Sick. Start around 90% of your last weights?" with **Apply** and **Not today**.
  - Apply scales the ghost weights of exercises last done before the break. It never overwrites typed values. Undo via toast.
  - **Never auto-applied.**
- Per-exercise comeback suggestions use the existing ProgressionHint chip with a "Comeback" variant, which replaces the normal hint for that exercise in that session.
- **Workout summary** during a comeback period (until every tracked lift is back, or `COMEBACK_TRACK_WEEKS` = 8 weeks): "Comeback: 3 of 5 lifts back to where you were."
- Setting **Comeback suggestions**, default **on**.

**Also**
- Expose the comeback history as data for Phase 10B: per break, the restart ratios and sessions to return.
- Tests:
  - break detection with day notes;
  - personal vs default factor selection;
  - rounding down to loadable weights;
  - "back to baseline" counting;
  - no suggestion without a baseline;
  - gym-adjusted baselines for calibrated machines.
- **Demo data:** include at least two breaks, one noted as Sick (~2 weeks) and one Travel (~3 weeks), with realistic dips and recoveries.

### Phase 9: Race your last session (optional)

- Setting **Race your last session**, default **off**.
- **Compared workout:** the most recent completed workout from the same template. If none, and the workout was started with Repeat workout, that workout. Otherwise the feature stays hidden for this session.
- **Matching:** by exercise, then by working-set position, the same positional idea PREVIOUS uses. Volume uses the app's existing volume function, so numbers agree with the summary. Machine exercises from a different gym are converted when calibration is confident.
- **Running comparison:** over completed working sets that have a match, the difference between today's and last time's volume, shown as a percentage of the matched volume. Extra sets with no match are shown separately ("+2 extra sets") and not mixed into the percentage.
- **Display:** a single slim line under the sticky header (≤ 24 px), e.g. "+4% vs last Push Day". The words "ahead" / "behind" are written, not colour alone. Nothing appears until the first comparable set is done.
- **Per set:** when a completed set beats its matched set (more weight at ≥ the same reps, or more reps at ≥ the same weight), show a small SVG up-mark with the accessible label "Beat last time". No animation beyond a subtle fade, and none with reduce motion.
- **Summary:** "Beat last Push Day by 6% (8,450 vs 7,970 kg) · 11 of 17 sets beat last time." Shown only when the setting is on.
- Tests: matching, extra sets, different exercise orders, removed exercises, supersets, other-gym conversion, a different unit.
- Gallery: header line states (ahead, behind, level, hidden), set mark, summary line.

### Phase 10A: What works for you, engine part 1 + validation harness

All insights share one pipeline:

> clean data → compute candidates → run the gates → word the survivors

Each insight has this structure:

```ts
{ id, kind, title, sentence, strength: 'strong' | 'moderate',
  evidence: { n, dateRange, bins: [{ label, n, median }], effect, unit, ci90,
              pPerm, qFdr, splitHalf: { first, second }, looStable },
  excluded: { suspects, unreliableLifts, windowsDropped },  // what was left out and why
  action?: { kind: 'adoptTarget', muscle, min, max } }
```

**Windows.** Consecutive 28-day windows aligned to Mondays, starting from the first workout. Drop the window in progress. Also drop windows containing:
- a break ≥ `BREAK_MIN_DAYS`;
- any day noted sick or injured;
- fewer than 4 workouts.

**Progress rate** of a lift in a window: Theil–Sen slope of `ln(session performance)` against days, using only that window's sessions (≥ 3 needed). Convert to % per month: `(exp(slope × 30.44) − 1) × 100`. Measuring the slope within a window keeps rep-range changes between windows from biasing it.

**Insight kind 1: set ranges per muscle** ("dose-response")
- x = the muscle's average weekly sets in the window, using the app's existing weekly-sets function (primary 1, secondary ½).
- y = the median progress rate of that muscle's **primary** reliable lifts with ≥ 3 sessions in the window. Skip the window for this muscle if there are none.
- Split windows into tertiles of x, from the author's own distribution. Each tertile needs ≥ `MIN_WINDOWS_PER_BIN` (4); you need ≥ `MIN_WINDOWS_TOTAL` (12) in total.
- Statistic: the best tertile's median y − the median y of the rest. Use a best-of-bins permutation test.
- Minimum effect `MIN_EFFECT_DOSE` = 1.0 percentage point per month.
- Sentence: "Your chest lifts progressed fastest at about 12–16 sets a week (+2.1% a month), compared with +0.6% at other amounts." Range labels are the tertile's actual x range, rounded to whole sets.
- Action: **Use 12–16 as my chest target**, which sets the existing per-muscle target. Confirmation sheet, Undo.

**Insight kind 2: rep-range payoff**
- Per lift and window, the dominant range is the one with ≥ 60% of working sets: heavy 1–5, moderate 6–12, light 13+. Otherwise the window is "mixed" and excluded.
- y = that lift's progress rate in the window. A window measured mostly in light sets uses whatever performance sets it has. If it has fewer than 3 sessions with performance sets, drop it.
- Two levels:
  - per lift, with ≥ 4 windows in each of at least two ranges;
  - pooled across reliable lifts, with the permutation **stratified by lift**.
- Minimum effect `MIN_EFFECT_REPS` = 1.0 point per month.
- Sentence: "Your squat progressed faster in blocks of mostly heavy sets (1–5 reps): +2.4% a month, against +0.8% in moderate blocks."

**Validation harness** (built now, extended in 10B)
- A **synthetic history generator**: realistic lifts with trends that slow over time, session noise of 3–5%, varying weekly sets and rep ranges, gyms, breaks, missing weeks.
- **Planted effects:**
  - progress clearly faster in one volume band for one muscle;
  - heavy blocks clearly better for one lift.
- **Null datasets:** no effects at all.
- Tests:
  - **Power:** a planted moderate effect over 14 months is found in ≥ 80% of seeds (e.g. 50 seeds).
  - **False positives:** on null data, ≤ 10% of seeds produce *any* insight (e.g. 100 seeds).
  - **Invariants:** no produced insight ever fails an invariant, across all seeds.
  - **Determinism:** same data gives an identical output.
  - Keep CI fast with fewer seeds by default, plus an npm script that runs the full seed counts. Record full-run results in PROGRESS.
- If power or false-positive targets aren't met, **tune the gates, not the test.** Record what changed.

### Phase 10B: What works for you, engine part 2 + all gates

**Insight kind 3: good-day conditions**
- **Unit:** one session of a reliable lift.
- **Expected value** uses **only earlier sessions**: a Theil–Sen line through that lift's previous 6 sessions within 70 days (≥ 4 needed), evaluated at this session's date. Skip if the last earlier session is > 21 days back; breaks belong to comebacks.
- **Residual** = `ln(actual / expected)`, shown as %.
- **Conditions,** with bins merged where needed until each has ≥ `MIN_SESSIONS_PER_BIN` (8):
  - days since the lift's primary muscle was last trained (1 / 2 / 3 / 4+);
  - workout start time (before 12:00 / 12–17 / after 17:00);
  - trained the day before (yes / no);
  - first exercise of the session vs later;
  - gym (free-weight lifts only, and only with ≥ 2 gyms meeting the bin minimum).
- **Levels:** pooled across lifts with permutation stratified by lift, and per lift for lifts with ≥ 30 sessions.
- **Minimum effect** `MIN_EFFECT_DAY` = 2.0% between the best bin and the rest.
- **Sentence:** "Your main lifts went about 3% better when the muscle had 3 or more days off (41 sessions) than after 1–2 days (57 sessions)."

**Insight kind 4: comeback history** (descriptive)
- Uses Phase 8 data.
- Shown when a break-length group has ≥ 2 breaks and ≥ 6 lift observations.
- Sentence: "After breaks of 2–3 weeks you restarted around 92% and were back where you were in a median of 3 sessions (4 breaks)."
- Gates G1, G2 and G8 apply. It isn't a hypothesis test, so the wording always states how many breaks it's based on.

**The gates.** An insight is shown **only if every gate applies and passes**:

| Gate | Check |
|---|---|
| G1 Data | Sample minimums for its kind |
| G2 Invariants | All Shared-definition invariants pass for every number and cited item |
| G3 Effect size | ≥ the kind's minimum effect |
| G4 Uncertainty | 90% bootstrap CI of the effect excludes 0 |
| G5 Many tests | Benjamini–Hochberg q ≤ `FDR_Q` (0.10) across **every** candidate tested in this run, all kinds together |
| G6 Replication | Split the data chronologically into halves. Effect has the same sign in both, and each half is ≥ ⅓ of the minimum effect. This guards against early-training gains and other time effects |
| G7 Stability | Leave-one-out: removing any single window or session doesn't flip the sign or drop the effect below ½ the minimum |
| G8 Plausibility | Values within the plausibility bounds. Out of bounds means a data problem: suppress and log |

- **Strength label:** "strong" when q ≤ 0.05 and every bin has ≥ 1.5× its minimum; otherwise "moderate". Both labels have passed every gate; nothing weaker is ever shown.
- **Wording rules:**
  - Never causal: no "causes", "makes you", "because". Use "went with", "your best X came when", "progressed faster in".
  - Every insight states its n and date range.
  - At most one decimal.
  - Units follow the app setting.
- **Not enough data:** for each kind, report what's missing, e.g. "Set ranges: needs 12 usable 4-week windows; you have 9."
- **Extend the harness:**
  - planted good-day effects;
  - full-pipeline null tests across all kinds together (≤ 10% of seeds produce any insight);
  - a golden-file test on demo data, reviewed by hand and committed. Any later change to it must be explained in PROGRESS.

### Phase 11: What works for you, UI

- **Entry points:** a third tile on History → Workouts next to Recaps and Records, and an optional home tile ("What works for you", hidden by default, available from Add tile) showing the top insight.
- **Screen** (`/history/insights`):
  - title, a one-line intro, then insight cards grouped by kind, strong first;
  - each card: the sentence with key numbers in tabular figures, the strength label in words, "Based on 41 sessions · Mar–Dec 2026", and a small chart where it helps (bin medians with n under each), with a text equivalent;
  - **How we worked this out** expands to:
    - the bins, n, medians and CI in plain language;
    - that it held in both halves of the history;
    - what was left out (unreliable high-rep lifts by name, suspect sets with links to their workouts, dropped windows and why).
  - "Adopt target" where available, with confirmation and Undo.
  - **Hide this** per insight, stored and in backups, with "Show hidden" at the bottom.
  - A "Still learning" section with the not-enough-data progress for each kind.
  - **Empty state** for new users: what it needs and roughly when it'll have enough.
- Computed lazily on opening, or idle, cached by data version. A quiet skeleton while computing; never blocks navigation.
- Light and dark, 360–672 px, long exercise and muscle names, kg/lb, reduce motion.
- Gallery: card in each kind and strength, expanded evidence, empty, still learning, hidden list.

### Phase 12: Final QA and docs

- Run the full validation harness (full seed counts) and record the results.
- Walk every new screen and state in the gallery at 360 and 390 px, light and dark. Fix overflow, contrast and focus issues.
- Check:
  - the active-workout screen with everything on (rest timer, race, comeback banner, unilateral, adjusted ghosts) still reads calmly, and logging a set is still one tap;
  - everything off looks exactly like before v2.
- Run the old-backup fixture import, a full backup round trip with all new data, CSV export, Load and Clear demo data.
- Update `docs/product-overview.md`:
  - data table;
  - "What it does";
  - remove gaps that are now closed;
  - keep the ones still open (bodyweight in volume, assisted-machine calibration).
- Update `README.md` where rules or locations changed.
- Final PROGRESS update with a "Before you deploy" checklist for the author:
  - export a backup from the phone first;
  - test on the phone from a preview build if possible;
  - then merge and deploy.
- **Don't deploy.**

---

## Config defaults (one file, all tunable)

```
E1RM_MAX_REPS = 12          CAL_MAX_REPS = 15           BW_MAX_GAP_DAYS = 14
SUSPECT_HIGH = 1.4          SUSPECT_LOW = 0.6
BOOTSTRAP_N = 2000          PERMUTATION_N = 2000        CI_LEVEL = 0.90      FDR_Q = 0.10
MIN_WINDOWS_PER_BIN = 4     MIN_WINDOWS_TOTAL = 12      MIN_SESSIONS_PER_BIN = 8
MIN_EFFECT_DOSE = 1.0 (%/month)   MIN_EFFECT_REPS = 1.0 (%/month)   MIN_EFFECT_DAY = 2.0 (%)
CAL_WINDOW_DAYS = 28        CAL_MIN_PAIRS = 3           CAL_MAX_SE = 0.04    CAL_SAME_BAND = 0.03
BREAK_MIN_DAYS = 10         LIFT_BREAK_MIN_DAYS = 21    BACK_TO_BASELINE = 0.97
COMEBACK_TRACK_WEEKS = 8    COMEBACK_DEFAULTS = {10–20d: 0.95, 21–41d: 0.90, 42–83d: 0.80, 84d+: 0.70, illnessOrInjury: −0.05}
```
