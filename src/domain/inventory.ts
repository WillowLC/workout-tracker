// Plate and bar inventory per gym, and loading a barbell from it in the app's unit.
import type { Bar, Exercise, Gym, GymInventory, PlateStock, Settings } from './types';
import { PLATES_KG, PLATES_LB, solvePlates, type Loading } from './plates';
import { kgToLb, lbToKg } from './units';

/** ID of the bar every default inventory starts with (stable, so a remembered choice survives). */
export const DEFAULT_BAR_ID = 'bar-standard';
export const MAX_PAIRS = 99;

export function standardPlates(unit: GymInventory['plateUnit']): PlateStock[] {
  return (unit === 'lb' ? PLATES_LB : PLATES_KG).map((weight) => ({ weight, pairs: null }));
}

/** Standard plates (unlimited) in the app's unit and one bar of the global bar weight: what the calculator always used. */
export function defaultInventory(settings: Pick<Settings, 'unit' | 'barWeightKg'>): GymInventory {
  const barKg = settings.barWeightKg > 0 ? settings.barWeightKg : 20;
  return {
    plateUnit: settings.unit,
    plates: standardPlates(settings.unit),
    bars: [{ id: DEFAULT_BAR_ID, name: 'Standard bar', weightKg: barKg }],
    defaultBarId: DEFAULT_BAR_ID,
  };
}

/** A gym's inventory, or the defaults for a gym without one and for workouts with no gym. */
export function inventoryFor(gym: Pick<Gym, 'inventory'> | undefined, settings: Pick<Settings, 'unit' | 'barWeightKg'>): GymInventory {
  return gym?.inventory ?? defaultInventory(settings);
}

export function withDefaultInventory<G extends Gym>(gym: G, settings: Pick<Settings, 'unit' | 'barWeightKg'>): G {
  return gym.inventory ? gym : { ...gym, inventory: defaultInventory(settings) };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isPos = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/**
 * An inventory from an untrusted source (a backup), or undefined if it is
 * unusable, so the gym falls back to the standard set. Bad plates and bars are
 * dropped one by one; a missing default bar becomes the first bar.
 */
export function sanitizeInventory(raw: unknown): GymInventory | undefined {
  if (!isObj(raw) || (raw.plateUnit !== 'kg' && raw.plateUnit !== 'lb') || !Array.isArray(raw.plates) || !Array.isArray(raw.bars)) return undefined;
  const plates: PlateStock[] = [];
  for (const p of raw.plates) {
    if (!isObj(p) || !isPos(p.weight) || p.weight > 1000) continue;
    const pairs = p.pairs === null ? null : typeof p.pairs === 'number' && Number.isFinite(p.pairs) && p.pairs >= 0 ? Math.min(MAX_PAIRS, Math.floor(p.pairs)) : undefined;
    if (pairs === undefined) continue;
    plates.push({ weight: p.weight, pairs });
  }
  const bars: Bar[] = [];
  for (const b of raw.bars) {
    if (!isObj(b) || typeof b.id !== 'string' || !b.id || typeof b.name !== 'string' || !isPos(b.weightKg) || b.weightKg > 1000) continue;
    if (bars.some((x) => x.id === b.id)) continue;
    bars.push({ id: b.id, name: b.name, weightKg: b.weightKg });
  }
  if (!bars.length) return undefined;
  const defaultBarId = typeof raw.defaultBarId === 'string' && bars.some((b) => b.id === raw.defaultBarId) ? raw.defaultBarId : bars[0].id;
  return { plateUnit: raw.plateUnit, plates, bars, defaultBarId };
}

/** The bar to load for an exercise at a gym: the one picked last time there, else the gym's default. */
export function barFor(inv: GymInventory, exercise: Pick<Exercise, 'barIds'> | undefined, gymId: string | undefined): Bar {
  const picked = exercise?.barIds?.[gymId ?? ''];
  return inv.bars.find((b) => b.id === picked) ?? inv.bars.find((b) => b.id === inv.defaultBarId) ?? inv.bars[0];
}

/** Remember a bar choice for this exercise at this gym (picking the gym's default forgets it). */
export function withBar<E extends Pick<Exercise, 'barIds'>>(e: E, gymId: string | undefined, barId: string, inv: GymInventory): E {
  const next = { ...e.barIds };
  const key = gymId ?? '';
  if (barId === inv.defaultBarId) delete next[key];
  else next[key] = barId;
  return { ...e, barIds: Object.keys(next).length ? next : undefined };
}

export const kgToUnit = (kg: number, unit: GymInventory['plateUnit']) => (unit === 'lb' ? kgToLb(kg) : kg);
export const unitToKg = (x: number, unit: GymInventory['plateUnit']) => (unit === 'lb' ? lbToKg(x) : x);
/** A bar's weight in the plate unit, to 2 decimals (a 45 lb bar is stored as 20.41 kg). */
export const barInUnit = (bar: Bar, unit: GymInventory['plateUnit']) => Math.round(kgToUnit(bar.weightKg, unit) * 100) / 100;

export interface BarbellLoad {
  plateUnit: GymInventory['plateUnit'];
  /** Target and bar in the plate unit. */
  target: number;
  bar: number;
  /** Plate sizes the gym has, heaviest first (for drawing). */
  sizes: number[];
  exact: Loading | null;
  below: Loading | null;
  above: Loading | null;
}

/** Solve a barbell weight (kg) with a gym's plates and a bar, in the gym's plate unit. */
export function loadBarbell(weightKg: number, inv: GymInventory, bar: Bar): BarbellLoad {
  const target = kgToUnit(weightKg, inv.plateUnit);
  const barW = barInUnit(bar, inv.plateUnit);
  const r = solvePlates(target, barW, inv.plates);
  const sizes = [...new Set(inv.plates.filter((p) => p.pairs !== 0).map((p) => p.weight))].sort((a, b) => b - a);
  return { plateUnit: inv.plateUnit, target, bar: barW, sizes, ...r };
}

/** The nearest weight (kg) this bar and these plates can make: exact if possible, ties go lighter. */
export function nearestLoadableKg(weightKg: number, inv: GymInventory, bar: Bar): number | undefined {
  const r = loadBarbell(weightKg, inv, bar);
  if (r.exact) return unitToKg(r.exact.total, inv.plateUnit);
  const pick = !r.below ? r.above : !r.above ? r.below : r.above.total - r.target < r.target - r.below.total ? r.above : r.below;
  return pick ? unitToKg(pick.total, inv.plateUnit) : undefined;
}
