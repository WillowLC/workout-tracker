// The gym calibration sheet, wired to the store (Phase 7B). Opened from an
// adjusted PREVIOUS cell or the exercise menu in a workout, and from the Gyms
// block on Exercise detail. The calibration result is passed in: the workout
// passes the one it already looked up, so opening the sheet computes nothing.
import { useAppStore } from '../../store/appStore';
import { useUiStore } from '../../store/uiStore';
import type { CalibrationResult } from '../../lib/analysis/calibration';
import { calibrationSentence, gymLabel, gymStatus, percentOf, type OverrideChoice } from '../../lib/calibrationDisplay';
import { makeOverride } from '../../domain/calibrationOverrides';
import { convertKg } from '../../domain/gymConversion';
import { formatKg } from '../../lib/format';
import { CalibrationPanel } from '../../components/GymCalibration';
import { Sheet } from '../../components/ui';

export interface CalibrationTarget {
  exerciseId: string;
  /** The gym the sheet is about ('' = no gym). */
  gymKey: string;
  /** A weight to show converted: `kg` at gym `from`, as it would be at `to`. */
  example?: { kg: number; from: string; to: string; /** Call `to` "here" (in a workout). */ here?: boolean };
  /** From a set row: copy the adjusted values into it. */
  use?: { label: string; onClick: () => void };
  /** D7: this gym's own last session, when PREVIOUS came from a newer one elsewhere ("60 kg × 12 on 14 Nov"). */
  hereLast?: string;
}

export function CalibrationSheet({ target, calibration, stepKg, onClose }: {
  target: CalibrationTarget | null;
  calibration: CalibrationResult | undefined;
  /** The exercise's weight step, for rounding the example. */
  stepKg: number;
  onClose: () => void;
}) {
  const gyms = useAppStore((s) => s.gyms);
  const exercises = useAppStore((s) => s.exercises);
  const unit = useAppStore((s) => s.settings.unit);
  const setOverride = useAppStore((s) => s.setCalibrationOverride);
  const showToast = useUiStore((s) => s.showToast);
  const ex = target ? exercises.find((e) => e.id === target.exerciseId) : undefined;
  const cal = target ? calibration?.exercises.get(target.exerciseId) : undefined;
  const g = target && cal ? cal.gym(target.gymKey) : undefined;
  const ref = cal?.referenceGym;
  const refName = ref !== undefined ? gymLabel(ref, gyms) : undefined;
  const gymName = target ? gymLabel(target.gymKey, gyms) : '';
  const name = ex?.name ?? 'This exercise';

  const status = g && refName !== undefined
    ? gymStatus(g, refName)
    : { kind: 'learning' as const, label: 'Still learning', detail: 'Log this exercise at more than one gym and Jim learns how they compare.', short: 'Learning', converted: false, yours: false };

  let example: string | undefined;
  if (target?.example && calibration) {
    const { kg, from, to, here } = target.example;
    const f = calibration.ghostFactor(target.exerciseId, from, to)?.factor;
    if (f !== undefined && Math.abs(f - 1) > 1e-9) {
      example = `${formatKg(kg, unit)} at ${gymLabel(from, gyms)} ≈ ${formatKg(convertKg(kg, f, stepKg), unit)} ${here ? 'here' : `at ${gymLabel(to, gyms)}`}.`;
    }
  }
  if (target?.hereLast) example = `${example ? `${example} ` : ''}Last time here: ${target.hereLast}.`;

  const current: OverrideChoice | undefined = g?.override ? { kind: g.override.kind, ...(g.override.percent !== undefined ? { percent: g.override.percent } : {}) } : undefined;
  const learned = g?.learned.kind === 'calibrated' || g?.learned.kind === 'same' ? percentOf(g.learned.factor) : undefined;

  const choose = (choice: OverrideChoice | undefined) => {
    if (!target || ref === undefined) return;
    const { exerciseId, gymKey } = target;
    const next = choice ? makeOverride(exerciseId, gymKey, ref, choice.kind, choice.percent, Date.now()) : undefined;
    onClose();
    void setOverride(exerciseId, gymKey, next).then((before) => {
      const what = !choice ? 'uses what Jim learns' : choice.kind === 'same' ? `same as ${refName}` : choice.kind === 'different' ? 'not converted' : `${Math.abs(choice.percent ?? 0)}% ${(choice.percent ?? 0) > 0 ? 'heavier' : 'lighter'}`;
      showToast(`${name} at ${gymName}: ${what}`, () => void setOverride(exerciseId, gymKey, before));
    });
  };

  return (
    <Sheet open={!!target} title={target ? `${name} · ${gymName}` : ''} onClose={onClose}>
      {target && (
        <CalibrationPanel
          key={`${target.exerciseId}:${target.gymKey}`}
          exerciseName={name}
          gymName={gymName}
          referenceName={refName}
          isReference={ref !== undefined && ref === target.gymKey}
          status={status}
          sentence={g && refName !== undefined ? calibrationSentence(name, gymName, refName, g) : undefined}
          example={example}
          current={current}
          learnedPercent={learned}
          canOverride={ref !== undefined}
          onChoose={choose}
          use={target.use}
        />
      )}
    </Sheet>
  );
}
