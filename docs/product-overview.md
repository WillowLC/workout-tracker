# Jim: product overview

A complete picture of what Jim does today, the data it keeps and the numbers it works out, written to brainstorm new features from. For the visual side see [`design-brief.md`](design-brief.md); for exact rules and code locations see the [README](../README.md).

---

## 1. In one paragraph

Jim is a strength-training log for one person, used on a phone at the gym. It's an installable web app (PWA) that works fully offline, with no account and no server: all data lives in the phone's browser storage (IndexedDB), and moving to a new device means exporting a JSON backup and importing it. Logging follows Strong and Hevy (exercises, sets of weight × reps, check each set off), and its core trick is memory: every set is pre-filled with what you did last time. On top of that sits a progress layer: records, progression hints, weekly sets per muscle on a body map, plateau alerts, a calendar with notes, an intensity rating per workout, and monthly and yearly recaps told as a swipeable story you can share as images.

**Ground rules that shape every idea:**
- **Local-first and private.** No backend, no accounts, no analytics, no network needed after the first load. Anything that needs a server or a third-party API is a big decision, not a feature tweak.
- **Single user.** No social features, sharing is by image export only.
- **The web platform's limits apply.** On iPhone a web app can't read Apple Health, run in the background, or show a live Lock Screen activity. It can vibrate on Android only (iPhone gets a haptic tick through a workaround on iOS 18+), and it can share files through the share sheet.
- **Fast at the gym beats everything.** The active-workout screen must never get slower or busier for the sake of a feature.
- **No emoji, ever** (UI, data, docs). SVG icons only.
- **The address never changes** (`/workout-tracker/` on GitHub Pages): browser data is tied to it.

---

## 2. The data Jim keeps

Weights are always stored in kg and converted for display. Times are milliseconds since 1970 (local time for anything calendar-based).

| Entity | Key fields | Notes |
|---|---|---|
| **Exercise** | name, body part, equipment, tracking type, primary and secondary muscles, rep range, weight step, cable height per gym, note, archived, custom or built-in | ~240 built-in (stable IDs, with how-to guides and photos), plus your own. Tracking types: weight & reps, weighted bodyweight, assisted bodyweight, reps only, duration, distance & duration |
| **Workout** | name, start, finish, gym, note, template it came from, exercises → sets, **intensity (1–10)**, volume comparison picked at finish, demo flag, catch-up state while open | The one without a finish time is the workout in progress |
| **Set** | type (normal, warm-up, drop, failure), weight, reps, duration, distance, RPE, completed, **completed at** (timestamp) | Every set has its own timestamp, so rest times and pacing could be derived |
| **Template** | name, folder, order, exercises with set types, target reps, rep range override, supersets | Structure only, never weights |
| **Folder** | name, order, schedule (weekly plan Mon–Sun, or a repeating cycle with rest days), collapsed | |
| **Gym** | name, demo flag | Workouts are tagged with one; PREVIOUS prefers the same gym |
| **Day note** | from, to (local dates), text, category (sick, injured, travel, holiday, work, rest, other) | Explains missed days on the calendar |
| **Personal record** | exercise, workout, set, kind (best set, e1RM, session volume), value, previous value and set | Derived from workouts and rebuilt whenever history changes |
| **Settings** | unit, bar weight, weight step per equipment, weekly set target (global and per muscle), count warm-ups, show RPE, progression hints, celebrations, current gym | |
| **App state** | quote shuffle bag, plateau snoozes, dismissed recap cards, recent volume comparisons, dismissed prompts, last backup time, **home tile layout** | |

**Muscles (24):** upper / mid / lower chest; front, side and rear delts; lats, upper back, traps, lower back; biceps long head, short head, brachialis; triceps long and lateral head; forearms; abs, obliques; quads, hamstrings, glutes, adductors, abductors, calves.

**Backups** carry all of the above except the PR table (rebuilt identically) and device-only details, so a restore on a new phone is identical. The CSV export has one row per set (Strong-style columns plus workout intensity).

---

## 3. What it does, area by area

### Logging a workout
- Start from **today's suggested template**, any template, **repeat** a past workout, or start empty.
- Each exercise shows **PREVIOUS** (last session's sets, matched by position, preferring the same gym, flagged "other gym" when it comes from elsewhere) and **BEST** (best set and best e1RM). Inputs are pre-filled with PREVIOUS as ghost values; ✓ saves them.
- **Set types:** warm-up, drop, failure; numbering skips warm-ups and drops.
- **Supersets** of 2+ exercises; completing a set jumps to the next exercise's set in the round.
- **Progression hints** (double progression within the rep range): "↑ Try 82.5 kg × 8", "→ Stay at 80 kg, aim for 9+ reps", "↓ Consider 77.5 kg". Tap to apply.
- **Weight stepper** (± the exercise's step) and a **plate calculator** with a drawn barbell.
- **Cable height** box on cable exercises, remembered per gym.
- **Notes:** per workout, per exercise every time, per exercise this session.
- **PR moment:** confetti and a toast when a set beats a record.
- **Plateau tag** on lifts with no new best for 6+ weeks.
- **Finishing:** unchecked sets with values can be completed or dropped; the summary shows duration, volume, sets, a volume comparison ("about 19 grand pianos"), a quote or fun fact, **How hard was it? (1–10)**, and the PRs as old → new. Update the template or save a new one.
- **Forgotten workouts:** a workout untouched for 3 hours offers to finish at the last set, to **log the missed sets first** (each counts as 2 minutes after the one before, and the workout ends a minute after the last), or to discard it.

### The Workout tab (home)
- A grid of **tiles** you arrange yourself: Today (the suggested workout with a Start button, or Resume during a workout), this week, week streak, recap ready, PRs this month, sets per muscle this week, most rested muscles, current gym, today's main lift (12-month e1RM), last workout, weekly volume (8 weeks), intensity this month, push : pull, next workout, time this week, the last 3 weeks with day notes, plateau alerts, your usual start time, backup, all-time volume, a quote or fact of the day, and the templates by folder.
- **Customise** (the pencil, or press and hold any tile): drag tiles anywhere (hold then drag on touch; mouse; or keyboard), remove them (with Undo), switch most between half and full width, add hidden ones back from **Add tile**, or **Reset to default layout**. Tiles with nothing to show (no recap due, no plateaus) stay out of the way until they do. The layout is saved on the device and in backups.

### Planning
- Templates in **folders**, each folder scheduled by weekday or as a **repeating cycle** (Push, Pull, Legs, Rest). The home screen suggests today's workout from the folder you last trained from; a missed workout waits instead of being skipped.

### Looking back
- **History** list with duration, volume, intensity, PRs and best sets; workout detail with a small muscle map; edit or delete past workouts (records recalculate).
- **Calendar** with drag-to-note day ranges (sick, travelling…).
- **Records**: every PR ever, filterable.
- **Exercise pages:** 12-month e1RM trend, About (photos, how-to, form cues, common mistakes), history, records with rep maxes (optionally per gym), charts.
- **Muscles:** body map by volume (sets vs your weekly target) or recency, for this week, **since your last rest day**, the last 4 weeks or any month; the most trained and furthest behind muscle; weekly sets per muscle with targets and 12-week / 12-month trends.

### Recaps (monthly and yearly)
Absolute totals and fair rates (per session, week, month, set, minute), each compared with the previous period and ranked against every other month or year, with auto-picked highlights. Then strength (e1RM per lift vs last period, or first set vs best ever for new lifts), records, consistency (weeks trained, streaks, gaps), balance (body-part split, push : pull, upper : lower, muscles under or over target), effort (rep ranges, set types, RPE), **intensity** (average, easy/moderate/hard split, hardest and easiest sessions, by weekday, by week or month, last 12 months, and what hard sessions had in common), habits (favourite day and time, top gym, toughest day), a playful **lifter type** (14 kinds), 12-month trends and a shareable summary. Shared as one card or a tall poster image.

---

## 4. Numbers Jim already computes

Useful to know before proposing a new stat: most of these are reusable.

- **Per set:** e1RM (Epley to 12 reps, Mayhew above), volume (weight × reps), working or not.
- **Per exercise:** best set, best e1RM, best session volume, rep maxes (1, 2, 3, 5, 8, 10, 12), session count, monthly best e1RM, plateau state, progression suggestion, PREVIOUS per gym.
- **Per workout:** duration (ignoring time left open after the last set), volume, sets, PRs, muscles worked, intensity.
- **Per muscle:** sets per week (primary 1, secondary ½), status vs target, days since last trained, 12-week and 12-month trends.
- **Per period** (any month or year): workouts, training days, rest days, time, sets, reps, volume, PRs by kind, distinct exercises, biggest session, longest session; rates per session / week / month / set / minute; average weight per rep; rankings among all periods; a 6-month baseline; week streaks; average gap and longest break; body-part shares; push : pull and upper : lower; rep-range split; set types; average RPE; average intensity with weekday, time-of-day, week, month and workout-name splits; favourite day and time; usual start time; top exercises and muscles; top gym; the current run of consecutive training days.

---

## 5. Known gaps and open questions

Not commitments, just things that are missing or have come up:

- **No rest timer.** It was removed on request; set timestamps would allow showing actual rest taken after the fact.
- **Bodyweight isn't tracked**, so bodyweight exercises have no load and relative strength (e.g. bench as × bodyweight) isn't possible.
- **Calories and heart rate aren't available.** A web app can't read Apple Health or Apple Watch data. Options, from simplest:
  1. a manual "active calories" field on the summary, typed from the Watch;
  2. an **Apple Shortcuts** bridge: you record the session on the Watch (Traditional Strength Training) as usual; after finishing in Jim, one tap runs a shortcut that reads the Health samples (active energy, heart rate) for the workout's time window and opens Jim with the values in the link, which Jim saves on that workout. Shortcuts can also log a workout into Health, so a session logged only in Jim could still count towards the rings;
  3. a native iOS wrapper (Capacitor or Swift) with HealthKit access: real automatic two-way sync, but it needs an Apple developer account, App Store or TestFlight distribution, and moves away from the zero-maintenance web app.
  - The Health app has no file import for workouts, and iPhone Safari has no Web Bluetooth, so neither a file nor a direct Watch or strap connection works from the web app. (On Android, Chrome's Web Bluetooth could read a standard heart-rate strap.)
- **Intensity is per workout only**, not per exercise; RPE exists per set but is optional and off by default. Correlating intensity with sleep, time since last session or previous-day training is possible from existing data (except sleep).
- **No deload or periodisation planning**; hints are per exercise, per session.
- **No goals** ("bench 100 kg by June", "train 4 times a week") or streak reminders. A web app can't send scheduled notifications reliably on iPhone.
- **Recaps exist for months and years only**; a weekly mini-recap, or a recap for a training block (a folder's cycle), would reuse the same engine.
- **Sharing is image-only.** No links, no friends, no leaderboards (by design).
- **Exercise substitutions** aren't suggested when a machine is busy, though muscles and equipment are tagged for every built-in exercise.
- **Body measurements and progress photos** aren't tracked.
