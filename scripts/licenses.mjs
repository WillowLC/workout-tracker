// Collects the licence of every open-source package that ships inside Jim
// (runtime dependencies from package-lock.json, plus the Workbox modules the
// service worker is built from) and writes src/data/licenses.generated.json,
// which Settings -> About -> Credits and licences shows in full.
//
// MIT, ISC, BSD and Apache all require their notice to travel with the app, so
// `npm run build` regenerates this file, and src/data/licenses.test.ts fails if
// it no longer matches package-lock.json.
// Run: npm run licenses
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { shippedPackages } from './shippedPackages.mjs';

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const LICENSE_FILE = /^(licen[cs]e|copying)(\.(md|txt))?$/i;
const NOTICE_FILE = /^notice(\.(md|txt))?$/i;

const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim();

/**
 * A package with no top-level licence file (victory-vendor) still carries the
 * licences of the code it bundles one folder down (lib-vendor/d3-array/LICENSE):
 * state the package's own licence from package.json and append those.
 */
function nestedLicences(path, name, license) {
  const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
  const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
  const parts = [];
  for (const dir of readdirSync(path, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const sub of readdirSync(join(path, dir.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
      const f = readdirSync(join(path, dir.name, sub.name)).find((x) => LICENSE_FILE.test(x));
      if (f) parts.push(`${sub.name}\n\n${read(join(path, dir.name, sub.name, f))}`);
    }
  }
  if (!parts.length) throw new Error(`${name}: no LICENSE file in ${path}`);
  return [`${name} is published under ${license}${author ? ` by ${author}` : ''}. It includes:`, ...parts].join('\n\n');
}

const out = shippedPackages(lock).map(({ path, name, version, license }) => {
  const files = readdirSync(path);
  const licenseFile = files.find((f) => LICENSE_FILE.test(f));
  const noticeFile = files.find((f) => NOTICE_FILE.test(f));
  let text = licenseFile ? read(join(path, licenseFile)) : nestedLicences(path, name, license);
  if (noticeFile && existsSync(join(path, noticeFile))) text += `\n\nNOTICE\n\n${read(join(path, noticeFile))}`;
  return { name, version, license, text };
});

writeFileSync('src/data/licenses.generated.json', `${JSON.stringify(out, null, 1)}\n`);
console.log(`Wrote licences for ${out.length} packages to src/data/licenses.generated.json`);
