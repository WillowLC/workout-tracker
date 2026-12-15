// Words for gym calibration (Phase 7B): the status of an exercise at a gym,
// and the sentences in the calibration sheet. Pure; no React.
import type { Gym, GymCalibrationOverride } from '../domain/types';
import type { ExerciseCalibration, GymCalibration } from './analysis';
import { OVERRIDE_PERCENT_MAX, OVERRIDE_PERCENT_MIN } from '../domain/calibrationOverrides';

/** Name for a gym key: '' is workouts logged without a gym. */
export function gymLabel(key: string, gyms: readonly Pick<Gym, 'id' | 'name'>[]): string {
  if (key === '') return 'No gym';
  return gyms.find((g) => g.id === key)?.name ?? 'A deleted gym';
}

/** Signed whole percent: how much heavier (+) or lighter (−) a factor reads. */
export const percentOf = (factor: number) => Math.round((factor - 1) * 100);

/** "reads about 15% heavier", "reads about 8% lighter", "reads about the same". */
export function readsText(factor: number): string {
  const p = percentOf(factor);
  if (p === 0) return 'reads about the same';
  return `reads about ${Math.abs(p)}% ${p > 0 ? 'heavier' : 'lighter'}`;
}

export type GymStatusKind = 'reference' | 'same' | 'heavier' | 'lighter' | 'learning' | 'different' | 'unresolved';

export interface GymStatus {
  kind: GymStatusKind;
  /** Short status for lists: "Reads 15% heavier", "Still learning: needs 2 more sessions". */
  label: string;
  /** Where it comes from, or what to do next. */
  detail: string;
  /** Short form for a menu hint: "+15%", "Same", "Learning". */
  short: string;
  /** Weights from this gym are converted (factor not 1). */
  converted: boolean;
  /** The user's own setting decides it. */
  yours: boolean;
}

const sessions = (n: number) => `${n} session${n === 1 ? '' : 's'}`;

function factorStatus(f: number, yours: boolean, detail: string): GymStatus {
  const p = percentOf(f);
  if (Math.abs(f - 1) < 1e-9 || p === 0) return { kind: 'same', label: 'About the same', detail, short: 'Same', converted: Math.abs(f - 1) >= 1e-9, yours };
  const word = p > 0 ? 'heavier' : 'lighter';
  return { kind: p > 0 ? 'heavier' : 'lighter', label: `Reads ${Math.abs(p)}% ${word}`, detail, short: `${p > 0 ? '+' : '−'}${Math.abs(p)}%`, converted: true, yours };
}

/**
 * Status of an exercise at one gym, against the exercise's reference gym
 * (`refName`). Overrides win, as they do in the engine.
 */
export function gymStatus(g: GymCalibration, refName: string): GymStatus {
  if (g.source === 'reference') {
    return { kind: 'reference', label: 'Reference', detail: `Most sessions. Other gyms are compared with this one.`, short: 'Reference', converted: false, yours: false };
  }
  const o = g.override;
  if (g.source === 'override' && o) {
    if (o.kind === 'different') return { kind: 'different', label: 'Different machine', detail: 'Your setting: weights here aren’t converted.', short: 'Not converted', converted: false, yours: true };
    if (g.toReference === undefined) {
      return { kind: 'unresolved', label: 'Not converted', detail: 'Your setting compares this gym with one that isn’t calibrated yet.', short: 'Not converted', converted: false, yours: true };
    }
    if (o.kind === 'same' && Math.abs(g.toReference - 1) < 1e-9) return { kind: 'same', label: `Same as ${refName}`, detail: 'Your setting.', short: 'Same', converted: false, yours: true };
    return factorStatus(g.toReference, true, 'Your setting.');
  }
  const l = g.learned;
  if (l.kind === 'same') return { kind: 'same', label: 'About the same', detail: `Learned from ${sessions(g.pairs)}. Weights aren’t converted.`, short: 'Same', converted: false, yours: false };
  if (l.kind === 'calibrated' && g.toReference !== undefined) return factorStatus(g.toReference, false, `Learned from ${sessions(g.pairs)}.`);
  if (l.kind === 'different') {
    return {
      kind: 'different',
      label: 'Might be a different machine',
      detail: `Weights here are about ${formatFactor(l.factor)} those at ${refName}, so they aren’t converted. If it is the same machine, set the difference yourself.`,
      short: 'Not converted',
      converted: false,
      yours: false,
    };
  }
  const need = l.kind === 'learning' ? l.needMore : 3;
  const why =
    l.kind === 'learning' && l.reason === 'noisy'
      ? 'Sessions here vary a lot, so it needs more of them.'
      : l.kind === 'learning' && l.reason === 'unstable'
        ? 'One session still changes the answer too much.'
        : `A session counts when it is within 4 weeks of one at ${refName}, at similar reps.`;
  // D7: still learning, but ghosts already use part of the measured difference.
  if (g.provisional && g.estimate) {
    const used = percentOf(g.provisional.toReference);
    const measured = percentOf(g.estimate.factor);
    if (used !== 0) {
      const word = used > 0 ? 'heavier' : 'lighter';
      return {
        kind: 'learning',
        label: `Estimate: about ${Math.abs(used)}% ${word}`,
        detail: `Measured ${Math.abs(measured)}% ${measured > 0 ? 'heavier' : 'lighter'} from ${sessions(g.provisional.sessions)}. Ghosts use ${Math.abs(used)}% until ${need} more session${need === 1 ? '' : 's'} agree${need === 1 ? 's' : ''}.${l.kind === 'learning' && l.reason !== 'few' ? ` ${why}` : ''}`,
        short: `~${used > 0 ? '+' : '−'}${Math.abs(used)}%`,
        converted: true,
        yours: false,
      };
    }
  }
  return { kind: 'learning', label: `Still learning: needs ${need} more session${need === 1 ? '' : 's'}`, detail: why, short: 'Learning', converted: false, yours: false };
}

/** "2.4×", "0.45×". */
export function formatFactor(f: number): string {
  const r = f >= 1 ? Math.round(f * 10) / 10 : Math.round(f * 100) / 100;
  return `${r}×`;
}

/** The sheet's headline: "Leg Press at Hotel reads about 15% heavier than at Downtown (learned from 6 sessions)." */
export function calibrationSentence(exercise: string, gymName: string, refName: string, g: GymCalibration): string | undefined {
  if (g.source === 'reference' || g.toReference === undefined) return undefined;
  const from = g.source === 'override' ? ' (your setting)' : g.pairs ? ` (learned from ${sessions(g.pairs)})` : '';
  return `${exercise} at ${gymName} ${readsText(g.toReference)} than at ${refName}${from}.`;
}

/** Which gym a workout's calibration sheet is about: the one of the pair that isn't the reference (this workout's gym if neither is). */
export function sheetGym(cal: Pick<ExerciseCalibration, 'referenceGym'> | undefined, from: string, to: string): string {
  if (cal?.referenceGym === to) return from;
  return to;
}

export type OverrideChoice = { kind: GymCalibrationOverride['kind']; percent?: number };

/** The percent field: "heavier" or "lighter" and a size; checks the stored bounds (−50 to +100). */
export function customPercent(size: number | undefined, direction: 'heavier' | 'lighter'): number | undefined {
  if (size === undefined || !Number.isFinite(size) || size <= 0) return undefined;
  const p = direction === 'heavier' ? size : -size;
  return p >= OVERRIDE_PERCENT_MIN && p <= OVERRIDE_PERCENT_MAX ? Math.round(p * 10) / 10 : undefined;
}

/** Most a custom difference can be in each direction. */
export const CUSTOM_MAX = { heavier: OVERRIDE_PERCENT_MAX, lighter: -OVERRIDE_PERCENT_MIN } as const;
