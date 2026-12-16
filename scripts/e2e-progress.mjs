// End-to-end check of the progress & motivation features with demo data.
//   BASE_URL=http://localhost:4173/ node scripts/e2e-progress.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';
const SHOTS = process.env.SHOTS ?? 'test-results';
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'no-preference' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

const step = (name) => console.log('•', name);
const shot = (name) => page.screenshot({ path: `${SHOTS}/progress-${name}.png`, fullPage: true });
function assert(cond, msg) {
  if (!cond) throw new Error('ASSERTION FAILED: ' + msg);
}
const esc = (s) => s.replace(/[()]/g, '\\$&');
async function addExercise(name) {
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill(name);
  await page.getByRole('button', { name: new RegExp('^' + esc(name)) }).first().click();
}

step('fresh load → Settings → Load demo data');
await page.goto(BASE);
await page.getByRole('button', { name: 'Get started' }).click();
await page.getByRole('button', { name: 'Start empty workout' }).waitFor();
await page.getByRole('link', { name: /Settings/ }).click();
// Developer options are hidden until the version line is tapped 7 times.
const version = page.getByRole('button', { name: /^Version / });
for (let i = 0; i < 7; i++) await version.click();
await page.getByText('Developer options shown').waitFor();
await page.getByRole('button', { name: 'Load' }).click();
await page.getByText(/Loaded \d+ demo workouts/).waitFor();

step('home: no gym selector, this week, plateau alert');
await page.getByRole('link', { name: /Workout/ }).click();
await page.getByRole('heading', { name: 'Sets this week', exact: true }).waitFor();
const weekCard = page.locator('section', { has: page.getByRole('heading', { name: 'Sets this week', exact: true }) });
assert(await weekCard.locator('[data-status]').count() > 3, 'weekly sets rows');
await page.getByRole('heading', { name: 'Plateau alerts' }).waitFor();
assert(await page.getByRole('button', { name: /Overhead Press \(Barbell\)/ }).count() === 1, 'OHP plateau on dashboard');
await shot('1-home');

step('start a workout: progression hints + plateau tag');
await page.getByRole('button', { name: 'Start empty workout' }).click();
await page.getByRole('button', { name: 'Add Exercises' }).click();
for (const n of ['Bench Press (Barbell)', 'Lateral Raise (Dumbbell)', 'Overhead Press (Barbell)', 'Leg Press']) await addExercise(n);
await page.getByRole('button', { name: /^Add \(4\)/ }).click();
const bench = page.getByRole('article', { name: 'Bench Press (Barbell)' });
const lateral = page.getByRole('article', { name: 'Lateral Raise (Dumbbell)' });
const ohp = page.getByRole('article', { name: 'Overhead Press (Barbell)' });
const legPress = page.getByRole('article', { name: 'Leg Press' });
await bench.getByRole('button', { name: /↑|Try 82.5 kg × 5/ }).waitFor();
assert(await bench.getByText('Try 82.5 kg × 5').count() === 1, 'bench increase hint');
assert(await lateral.getByText('Consider 10 kg').count() === 1, 'lateral raise lighter hint');
assert(await ohp.getByText(/Plateau · \d+ weeks/).count() === 1, 'OHP plateau tag');
const legPrevMain = await legPress.locator('[data-set-row]').first().innerText();
await bench.getByRole('button', { name: 'Bench Press (Barbell) options' }).click();
const menu = page.getByRole('dialog', { name: 'Bench Press (Barbell)' });
assert(await menu.getByRole('button', { name: 'Rep range: 5–8' }).count() === 1, 'rep range in ⋯ menu');
assert(await menu.getByRole('button', { name: 'Weight step: 2.5 kg' }).count() === 1, 'weight step in ⋯ menu');
assert(await menu.getByRole('button', { name: /Cable height/ }).count() === 0, 'no cable height for a barbell lift');
await menu.getByRole('button', { name: 'Close' }).click();
await shot('2-workout-hints');

step('switching gyms: PREVIOUS follows the newest session, converted for the hotel (D7)');
const legGhost = () => legPress.locator('[data-set-row]').first().getByRole('textbox').first().getAttribute('placeholder');
const legGhostMain = await legGhost();
await page.getByRole('button', { name: /Gym for this workout: Demo Gym Downtown/ }).click();
await page.getByRole('dialog', { name: 'Gym for this workout' }).getByRole('button', { name: 'Demo Hotel Gym' }).click();
await page.getByRole('button', { name: /Gym for this workout: Demo Hotel Gym/ }).waitFor();
const adjustedPrev = legPress.getByRole('button', { name: /^Previous, at another gym: .*Adjusted for this gym/ }).first();
await adjustedPrev.waitFor();
const legGhostHotel = await legGhost();
console.log('   Leg Press ghost:', legGhostMain, '→', legGhostHotel, '(newer downtown session, converted)');
assert(legGhostMain !== legGhostHotel, 'ghost weight converted at the hotel');
assert(legPrevMain.split('\n')[1] === (await legPress.locator('[data-set-row]').first().innerText()).split('\n')[1], 'PREVIOUS is the newer downtown session');
await page.waitForTimeout(300); // let the IndexedDB write land before reloading
await page.goto(BASE + 'settings');
await page.getByText(/current: Demo Hotel Gym/).waitFor(); // the switch is remembered for next workouts
await page.goto(BASE + 'workout');
await page.getByRole('button', { name: /Gym for this workout/ }).click();
await page.getByRole('dialog', { name: 'Gym for this workout' }).getByRole('button', { name: 'Demo Gym Downtown' }).click();

step('cable exercises always show the cable height box, saved per gym');
assert(await bench.getByRole('textbox', { name: /cable height/ }).count() === 0, 'no cable height box for a barbell lift');
await page.getByRole('button', { name: 'Add Exercises' }).click();
await addExercise('Archer Pull (Cable)');
await page.getByRole('button', { name: /^Add \(1\)/ }).click();
const archer = page.getByRole('article', { name: 'Archer Pull (Cable)' });
const archerHeight = archer.getByRole('textbox', { name: 'Archer Pull (Cable) cable height' });
await archerHeight.fill('7');
await archerHeight.press('Enter');
await page.waitForTimeout(300);
await page.reload();
assert((await archerHeight.inputValue()) === '7', 'cable height remembered');
await shot('2b-cable-height');
await archer.getByRole('button', { name: 'Archer Pull (Cable) options' }).click();
await page.getByRole('dialog', { name: 'Archer Pull (Cable)' }).getByRole('button', { name: 'Remove exercise' }).click();

step('tap the hint → weight applied to working sets');
await bench.getByRole('button', { name: /Try 82.5 kg × 5/ }).click();
assert((await bench.getByRole('textbox', { name: 'Set 1 KG' }).inputValue()) === '82.5', 'hint applied');

step('complete a heavier set → confetti + PR toast');
await bench.getByRole('textbox', { name: 'Set 1 REPS' }).fill('5');
await bench.getByRole('button', { name: /Complete set 1/ }).click();
await page.getByText(/New PR/).waitFor();
assert(await page.getByText(/82.5 kg × 5 \(was 80 kg × 8\)/).count() === 1, 'toast shows old → new');
await page.waitForTimeout(200);
assert(await page.locator('canvas').count() > 0, 'confetti canvas');
await shot('3-pr-toast');

step('finish → summary: PRs with old → new and a volume comparison');
await page.getByRole('button', { name: 'Finish' }).click();
const dlg = page.getByRole('dialog', { name: 'Unfinished sets' });
if (await dlg.isVisible().catch(() => false)) await dlg.getByRole('button', { name: 'Discard them' }).click();
await page.getByText('Congratulations!').waitFor();
assert(await page.getByText(/that’s/).count() >= 1, 'volume comparison line');
assert(await page.getByText(/80 kg × 8 →/).count() === 1, 'PR old → new on summary');
await shot('4-summary');
await page.getByRole('button', { name: 'Done' }).click();

step('History → Records has the new PR');
await page.getByRole('link', { name: /History/ }).click();
await page.getByText(/lifted all time/).waitFor();
await page.getByRole('button', { name: /Records/ }).click();
await page.getByText(/PRs this year/).waitFor();
const firstTrophy = page.locator('li button').first();
assert((await firstTrophy.innerText()).includes('Bench Press (Barbell)'), 'newest trophy is the bench PR');
await shot('5-trophies');
await firstTrophy.click();
await page.getByText(/Muscles worked|Demo Gym Downtown/).first().waitFor();
await shot('6-workout-detail');

step('History → Muscles: map + weekly sets');
await page.goto(BASE + 'history?view=muscles');
await page.locator('[data-muscle="chest_mid"]').first().waitFor();
assert(await page.locator('svg [data-muscle]').count() > 30, 'muscle paths');
assert(await page.locator('[data-muscle="chest_mid"][data-level]:not([data-level="0"])').count() > 0, 'mid chest shaded this week');
await page.locator('[data-muscle="chest_mid"]').first().click();
await page.getByRole('dialog', { name: 'Mid chest' }).getByText('Exercises that hit it').waitFor();
await shot('7-muscles');
await page.keyboard.press('Escape');
await page.getByRole('tab', { name: 'Recency' }).click();
await shot('7b-muscles-recency');

step('Muscles: weekly sets across the last 12 months');
await page.getByRole('region', { name: 'Weekly sets, last 12 months' }).waitFor();
assert(await page.getByRole('img', { name: /average weekly sets by month/ }).count() >= 3, 'muscle month trends');

step('History → Recaps: a month and a year open');
await page.goto(BASE + 'history/recaps');
await page.getByRole('button', { name: /in lifting|so far/ }).first().click();
await page.locator('[data-recap-card]').first().waitFor();
assert(await page.locator('[data-recap-card]').count() >= 12, 'year recap has all cards');
await shot('8-year-recap');
await page.goto(BASE + 'history/recaps');
await page.getByRole('button', { name: /November 2026/ }).first().waitFor();
assert(await page.getByText(/\d+ workouts · [\d.,]+k? kg/).count() > 3, 'months list shows workouts and volume');
await page.getByRole('button', { name: /November 2026/ }).first().click();
await page.locator('[data-recap-card]').first().waitFor();
assert(await page.locator('[data-recap-card]').count() >= 10, 'month recap has all cards');
for (const title of ['Per session', 'Per week, per month', 'Strength', 'Totals', 'Records', 'Consistency', 'Balance', 'Effort']) {
  assert(await page.getByRole('heading', { name: title, exact: true }).count() === 1, `${title} card`);
}
assert(await page.getByRole('row', { name: /^Volume .* kg/ }).count() >= 2, 'volume per session and per week rows');
assert(await page.getByRole('list', { name: 'Highlights' }).getByRole('listitem').count() >= 1, 'highlights');
for (const title of ['Top lifts', 'Trends', 'Your lifter type']) {
  assert(await page.getByRole('heading', { name: title, exact: true }).count() === 1, `${title} card`);
}
assert(await page.getByRole('img', { name: /e1RM by month/ }).count() >= 1, 'lift trend lines');
assert(await page.getByRole('img', { name: /average weekly sets by month/ }).count() >= 1, 'muscle trend bars');
await shot('9-month-recap');

step('share the full recap as one long image');
const posterDownload = page.waitForEvent('download', { timeout: 30000 });
await page.getByRole('button', { name: 'Share full recap' }).click();
const poster = await posterDownload;
assert(/jim-recap-2026-11-full-.*\.png$/.test(poster.suggestedFilename()), 'poster file name ' + poster.suggestedFilename());

step('exercise page shows a 12-month 1RM trend');
await page.goto(BASE + 'exercises');
await page.getByRole('button', { name: /^Squat \(Barbell\)/ }).first().click();
await page.getByRole('heading', { name: /Estimated 1RM, last 12 months/ }).waitFor();
assert(await page.getByRole('img', { name: /e1RM by month over the last 12 months/ }).count() === 1, 'exercise trend line');

step('calendar: months run oldest to newest, top to bottom');
await page.goto(BASE + 'history/calendar');
await page.getByRole('region', { name: 'November 2026' }).waitFor();
{
  const titles = await page.locator('main section').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const dates = titles.map((t) => new Date(`1 ${t}`).getTime());
  assert(dates.length > 1 && dates.every((d, i) => i === 0 || d > dates[i - 1]), 'months in chronological order');
  const last = page.locator('main section').last();
  assert(await last.evaluate((el) => el.getBoundingClientRect().top < window.innerHeight), 'opens at the current month');
}
await shot('9b-calendar');

step('calendar: drag across days to add a note (mouse, then hold-and-drag on touch)');
{
  const cell = (d) => page.locator(`[data-day="${d}"]`);
  const center = async (d) => {
    await cell(d).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const b = await cell(d).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  // Mouse: press on the 10th, drag to the 13th.
  const a = await center('2026-11-10');
  const b = await center('2026-11-13');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, a.y, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  assert(/selected/.test(await cell('2026-11-12').getAttribute('aria-label')), 'days light up while dragging');
  await page.mouse.up();
  const dlg = page.getByRole('dialog', { name: /(10\D{1,3}13 Nov|Nov 10\D{1,3}13).*\(4 days\)/ });
  await dlg.waitFor();
  await dlg.getByRole('textbox', { name: 'Note' }).fill('Flu, stayed home');
  await dlg.getByRole('button', { name: 'Add note' }).click();
  await dlg.waitFor({ state: 'hidden' });
  const novNotes = page.getByRole('list', { name: 'Notes in November 2026' });
  await novNotes.getByText('Flu, stayed home').waitFor();
  for (const d of ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13']) assert(/has a note/.test(await cell(d).getAttribute('aria-label')), `${d} marked as noted`);
  assert(!/has a note/.test(await cell('2026-11-14').getAttribute('aria-label')), 'range ends on the 13th');

  // Touch: a quick swipe scrolls and selects nothing.
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: Math.round(p.x), y: Math.round(p.y) }] : [] });
  const s = await center('2026-11-17');
  const before = await page.evaluate(() => window.scrollY);
  await touch('touchStart', s);
  for (let i = 1; i <= 6; i++) await touch('touchMove', { x: s.x, y: s.y - i * 25 });
  await touch('touchEnd');
  await page.waitForTimeout(500);
  assert(await page.getByRole('dialog').count() === 0, 'a swipe does not open the note sheet');
  assert((await page.evaluate(() => window.scrollY)) !== before, 'a swipe still scrolls the calendar');

  // Touch: hold the 17th, then drag to the 19th.
  const t1 = await center('2026-11-17');
  const t2 = await center('2026-11-19');
  await touch('touchStart', t1);
  await page.waitForTimeout(650);
  for (let i = 1; i <= 6; i++) await touch('touchMove', { x: t1.x + ((t2.x - t1.x) * i) / 6, y: t1.y + ((t2.y - t1.y) * i) / 6 });
  await touch('touchEnd');
  const dlg2 = page.getByRole('dialog', { name: /(17\D{1,3}19 Nov|Nov 17\D{1,3}19).*\(3 days\)/ });
  await dlg2.waitFor();
  await dlg2.getByRole('button', { name: 'Holiday' }).click();
  await dlg2.getByRole('button', { name: 'Add note' }).click();
  await novNotes.getByText('Holiday').waitFor();
  await shot('9d-calendar-notes');

  // Edit from the list, delete, undo.
  await novNotes.getByRole('button', { name: /Flu, stayed home/ }).click();
  const edit = page.getByRole('dialog', { name: /10\D{1,3}13 Nov|Nov 10\D{1,3}13/ });
  await edit.getByRole('button', { name: 'Delete' }).click();
  await page.getByText('Note deleted').waitFor();
  assert(await novNotes.getByText('Flu, stayed home').count() === 0, 'note deleted');
  await page.getByRole('button', { name: 'Undo' }).click();
  await novNotes.getByText('Flu, stayed home').waitFor();

  // Notes survive a reload.
  await page.reload();
  await page.getByRole('list', { name: 'Notes in November 2026' }).getByText('Holiday').waitFor();
}

step('a workout left open overnight offers to finish at the last set');
await page.goto(BASE);
await page.getByRole('button', { name: 'Start empty workout' }).click();
await page.getByRole('button', { name: 'Add Exercises' }).click();
await addExercise('Lat Pulldown Bicep Curl - Close Grip (Cable)');
await page.getByRole('button', { name: /^Add \(1\)/ }).click();
await page.getByRole('article', { name: 'Lat Pulldown Bicep Curl - Close Grip (Cable)' }).waitFor();
await page.waitForTimeout(300);
await page.evaluate(async () => {
  const req = indexedDB.open('jim');
  const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = rej; });
  const tx = db.transaction('workouts', 'readwrite');
  const store = tx.objectStore('workouts');
  const all = await new Promise((res) => { const r = store.getAll(); r.onsuccess = () => res(r.result); });
  const w = all.find((x) => x.finishedAt === undefined);
  const start = Date.now() - 26 * 3600_000;
  w.startedAt = start;
  w.exercises[0].sets[0] = { ...w.exercises[0].sets[0], weight: 30, reps: 12, completed: true, completedAt: start + 40 * 60_000 };
  store.put(w);
  await new Promise((res) => (tx.oncomplete = res));
});
await page.goto(BASE + 'history');
await page.getByText('Left open? Tap to finish it').waitFor();
await page.goto(BASE + 'workout');
const staleDlg = page.getByRole('dialog', { name: 'Forgot to finish?' });
await staleDlg.waitFor();
await shot('9c-forgot-to-finish');
await staleDlg.getByRole('button', { name: /^Finish (yesterday|[A-Z][a-z]+day) at/ }).click();
await page.getByText('Congratulations!').waitFor();
assert(await page.getByText('41m', { exact: true }).count() === 1, 'duration ends just after the last set');
await page.getByRole('button', { name: 'Done' }).click();

step('clear demo data keeps real workouts');
await page.goto(BASE + 'settings');
await page.getByRole('button', { name: 'Clear' }).click();
await page.getByText(/Removed \d+ demo workouts/).waitFor();
await page.getByRole('link', { name: /History/ }).click();
assert(await page.getByRole('button', { name: /Workout/ }).filter({ hasText: /DEMO/ }).count() === 0, 'no demo cards');
assert(await page.getByText('Bench Press (Barbell)').count() >= 1, 'real workout kept');
await shot('10-after-clear');

step('dev components page renders the new components');
await page.goto(BASE + 'dev/components');
await page.getByRole('heading', { name: 'Yearly recap cards' }).waitFor();

assert(errors.length === 0, 'console errors:\n' + errors.join('\n'));
console.log('E2E PROGRESS OK');
await browser.close();
