import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BAR_ID, barFor, defaultInventory, inventoryFor, loadBarbell, nearestLoadableKg, sanitizeInventory, standardPlates, withBar,
} from './inventory';
import { DEFAULT_SETTINGS, type GymInventory } from './types';
import { lbToKg } from './units';
import { makeBackup, validateBackup } from './backup';

const kgGym: GymInventory = {
  plateUnit: 'kg',
  plates: [{ weight: 20, pairs: 2 }, { weight: 10, pairs: 1 }, { weight: 2.5, pairs: null }],
  bars: [{ id: 'oly', name: 'Olympic', weightKg: 20 }, { id: 'ez', name: 'EZ bar', weightKg: 10 }],
  defaultBarId: 'oly',
};
const lbGym: GymInventory = { plateUnit: 'lb', plates: standardPlates('lb'), bars: [{ id: 'b', name: 'Bar', weightKg: lbToKg(45) }], defaultBarId: 'b' };

describe('inventory', () => {
  it('defaults to what the calculator always used', () => {
    expect(defaultInventory(DEFAULT_SETTINGS)).toEqual({
      plateUnit: 'kg',
      plates: [25, 20, 15, 10, 5, 2.5, 1.25].map((weight) => ({ weight, pairs: null })),
      bars: [{ id: DEFAULT_BAR_ID, name: 'Standard bar', weightKg: 20 }],
      defaultBarId: DEFAULT_BAR_ID,
    });
    const lb = defaultInventory({ unit: 'lb', barWeightKg: 15 });
    expect(lb.plates.map((p) => p.weight)).toEqual([45, 35, 25, 10, 5, 2.5]);
    expect(lb.bars[0].weightKg).toBe(15);
    expect(inventoryFor(undefined, DEFAULT_SETTINGS)).toEqual(defaultInventory(DEFAULT_SETTINGS));
    expect(inventoryFor({ inventory: kgGym }, DEFAULT_SETTINGS)).toBe(kgGym);
  });

  it('gives the same plates as before for an unedited gym (behaviour unchanged)', () => {
    const inv = defaultInventory(DEFAULT_SETTINGS);
    const r = loadBarbell(102.5, inv, inv.bars[0]);
    expect(r.exact?.perSide).toEqual([25, 15, 1.25]);
  });

  it('remembers the bar per exercise per gym, and forgets it when the default is picked', () => {
    const ex = { barIds: undefined as Record<string, string> | undefined };
    expect(barFor(kgGym, ex, 'g1').id).toBe('oly');
    const picked = withBar(ex, 'g1', 'ez', kgGym);
    expect(picked.barIds).toEqual({ g1: 'ez' });
    expect(barFor(kgGym, picked, 'g1').id).toBe('ez');
    expect(barFor(kgGym, picked, 'g2').id).toBe('oly');
    expect(withBar(picked, 'g1', 'oly', kgGym).barIds).toBeUndefined();
    expect(withBar(ex, undefined, 'ez', kgGym).barIds).toEqual({ '': 'ez' });
    // A bar that was deleted falls back to the default.
    expect(barFor(kgGym, { barIds: { g1: 'gone' } }, 'g1').id).toBe('oly');
  });

  it('solves lb plates for a kg weight and reports the real total', () => {
    const r = loadBarbell(100, lbGym, lbGym.bars[0]);
    expect(r.bar).toBe(45);
    expect(r.exact).toBeNull();
    expect(r.below?.total).toBe(220); // 220.46 lb wanted
    expect(r.above?.total).toBe(225);
    // A weight set from a 225 lb chip loads exactly.
    expect(loadBarbell(lbToKg(225), lbGym, lbGym.bars[0]).exact?.perSide).toEqual([45, 45]);
    // Even after display rounding to 102.06 kg.
    expect(loadBarbell(102.06, lbGym, lbGym.bars[0]).exact?.total).toBe(225);
    expect(r.sizes).toEqual([45, 35, 25, 10, 5, 2.5]);
  });

  it('rounds to the nearest loadable weight, ties going lighter', () => {
    const bar = kgGym.bars[0];
    expect(nearestLoadableKg(41, kgGym, bar)).toBe(40);
    expect(nearestLoadableKg(42.5, kgGym, bar)).toBe(40); // tie between 40 and 45
    expect(nearestLoadableKg(43, kgGym, bar)).toBe(45);
    expect(nearestLoadableKg(10, kgGym, bar)).toBe(20); // below the bar: the bar
    expect(nearestLoadableKg(lbToKg(100), lbGym, lbGym.bars[0])).toBeCloseTo(lbToKg(100));
  });

  it('sanitises an inventory from a backup', () => {
    expect(sanitizeInventory(kgGym)).toEqual(kgGym);
    expect(sanitizeInventory(undefined)).toBeUndefined();
    expect(sanitizeInventory({ ...kgGym, plateUnit: 'st' })).toBeUndefined();
    expect(sanitizeInventory({ ...kgGym, bars: [] })).toBeUndefined();
    const messy = sanitizeInventory({
      plateUnit: 'kg',
      plates: [{ weight: 20, pairs: 2.7 }, { weight: -5, pairs: 1 }, { weight: 10, pairs: 'x' }, { weight: 5, pairs: null }, { weight: 2.5, pairs: 500 }, 'junk'],
      bars: [{ id: 'a', name: 'A', weightKg: 20 }, { id: 'a', name: 'Dup', weightKg: 15 }, { id: 'b', name: 'B', weightKg: 0 }],
      defaultBarId: 'missing',
    });
    expect(messy).toEqual({ plateUnit: 'kg', plates: [{ weight: 20, pairs: 2 }, { weight: 5, pairs: null }, { weight: 2.5, pairs: 99 }], bars: [{ id: 'a', name: 'A', weightKg: 20 }], defaultBarId: 'a' });
  });

  it('a backup with a broken inventory imports, with that gym back on standard plates', () => {
    const base = makeBackup({ exercises: [], workouts: [], templates: [] }, 1);
    const r = validateBackup({ ...base, gyms: [
      { id: 'a', name: 'Good', inventory: kgGym },
      { id: 'b', name: 'Broken', inventory: { plateUnit: 'stone', plates: 'x', bars: [] } },
      { id: 'c', name: 'Old' },
    ] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.gyms).toEqual([{ id: 'a', name: 'Good', inventory: kgGym }, { id: 'b', name: 'Broken' }, { id: 'c', name: 'Old' }]);
  });
});
