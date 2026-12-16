// The open-source notices shown in Settings -> About -> Credits and licences must
// cover exactly what ships. If this fails after adding, removing or updating a
// package, run `npm run licenses` and commit the result.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { shippedPackages } from '../../scripts/shippedPackages.mjs';
import licenses from './licenses.generated.json';

const lock = JSON.parse(readFileSync(new URL('../../package-lock.json', import.meta.url), 'utf8'));

describe('third-party licences', () => {
  it('lists every shipped package at its locked version', () => {
    const expected = shippedPackages(lock).map((p) => `${p.name}@${p.version}`);
    expect(licenses.map((l) => `${l.name}@${l.version}`)).toEqual(expected);
  });

  it('carries the full licence text for each one', () => {
    for (const l of licenses) {
      expect(l.text.length, `${l.name} has no licence text`).toBeGreaterThan(200);
      expect(l.license, `${l.name} has no licence name`).not.toBe('');
    }
  });

  it('includes the React, Dexie and service worker notices', () => {
    const names = new Set(licenses.map((l) => l.name));
    for (const n of ['react', 'react-dom', 'dexie', 'recharts', 'workbox-window', 'workbox-precaching']) expect(names.has(n), n).toBe(true);
    expect(licenses.find((l) => l.name === 'dexie')?.text).toContain('NOTICE');
  });
});
