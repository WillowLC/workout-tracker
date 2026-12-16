// App Store screenshots from the real app with demo data, at the 6.9-inch
// iPhone size Apple requires (1320 x 2868: 440 x 956 at 3x), in dark and light.
// Run against a production build:
//   npm run build && npm run preview      (in another terminal)
//   npm run store:screens
// Output: store-assets/screenshots/<dark|light>/NN-name.png (git-ignored).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';
const OUT = 'store-assets/screenshots';

const browser = await chromium.launch();
for (const scheme of ['dark', 'light']) {
  mkdirSync(`${OUT}/${scheme}`, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, colorScheme: scheme, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const shot = async (name) => {
    await page.waitForTimeout(700); // charts and count-up numbers settle
    await page.screenshot({ path: `${OUT}/${scheme}/${name}.png` });
    console.log(`${scheme}/${name}`);
  };

  // Fresh app: welcome, unlock developer options, load demo data.
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('link', { name: /Settings/ }).click();
  const version = page.getByRole('button', { name: /^Version / });
  for (let i = 0; i < 7; i++) await version.click();
  await page.getByRole('button', { name: 'Load' }).click();
  await page.getByText(/Loaded \d+ demo workouts/).waitFor();
  await page.waitForTimeout(5500); // toasts gone

  // Banners that don't belong in a store screenshot: the web install hint (never
  // shown in the iPhone app) and the backup reminder.
  const dismissBanner = async (text) => {
    const banner = page.locator('div', { has: page.getByText(text) }).filter({ has: page.getByRole('button', { name: 'Dismiss' }) }).last();
    if (await banner.count()) await banner.getByRole('button', { name: 'Dismiss' }).first().click();
  };
  await page.goto(`${BASE}history`);
  await page.waitForTimeout(800);
  await dismissBanner('Back up your data');

  await page.goto(BASE);
  await page.getByRole('heading', { name: 'Sets this week', exact: true }).waitFor();
  await dismissBanner(/Install Jim/);
  await shot('01-home');

  await page.goto(`${BASE}history/insights`);
  await page.getByRole('heading', { name: /What works for you/i }).first().waitFor();
  await page.waitForTimeout(3000); // analysis runs in a worker
  await shot('02-insights');

  await page.goto(`${BASE}history?view=muscles`);
  await page.getByRole('button', { name: 'Last 4 weeks' }).click();
  await page.waitForTimeout(1200);
  await shot('03-muscles');

  await page.goto(`${BASE}history/records`);
  await page.waitForTimeout(1200);
  await shot('04-records');

  await page.goto(`${BASE}history/recaps`);
  await page.getByRole('button', { name: /November 2026/ }).first().click();
  await page.locator('[data-recap-card]').first().waitFor();
  await shot('05-recap');

  await page.goto(`${BASE}exercises`);
  await page.getByRole('button', { name: /^Squat \(Barbell\)/ }).first().click();
  await page.getByRole('heading', { name: /Estimated 1RM, last 12 months/ }).waitFor();
  await shot('06-exercise');

  await page.goto(`${BASE}history/calendar`);
  await page.waitForTimeout(1200);
  await shot('07-calendar');

  // Last, so the other screens don't show the resume bar.
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Start empty workout' }).click();
  await page.getByRole('button', { name: 'Add Exercises' }).click();
  for (const n of ['Bench Press (Barbell)', 'Lateral Raise (Dumbbell)', 'Overhead Press (Barbell)']) {
    await page.getByRole('searchbox', { name: 'Search exercises' }).fill(n);
    await page.getByRole('button', { name: new RegExp(`^${n.replace(/[()]/g, '\\$&')}`) }).first().click();
  }
  await page.getByRole('button', { name: /^Add \(3\)/ }).click();
  await page.getByRole('article', { name: 'Bench Press (Barbell)' }).waitFor();
  await shot('08-workout');

  await ctx.close();
}
await browser.close();
console.log(`Screenshots in ${OUT}/`);
