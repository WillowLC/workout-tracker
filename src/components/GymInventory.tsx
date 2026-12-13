// Editing a gym's plates and bars (Settings → Gyms → a gym). Pure: the screen saves.
import { useState } from 'react';
import type { Bar, GymInventory, PlateStock, Settings } from '../domain/types';
import { MAX_PAIRS, barInUnit, kgToUnit, standardPlates, unitToKg } from '../domain/inventory';
import { newId } from '../domain/ids';
import { formatNumber } from '../domain/units';
import { Button, Card, Sheet, Toggle, inputClass } from './ui';
import { NumberInput } from './inputs';
import { IconCheck, IconClose, IconEdit, IconMinus, IconPlus } from './icons';

type Unit = Settings['unit'];

export interface InventoryEditorProps {
  inventory: GymInventory;
  /** The app's unit, for "= 20.4 kg" hints when the gym's plates differ. */
  appUnit: Unit;
  /** A change to save. `undo` is set for changes worth an Undo toast (removals, resets). */
  onChange: (next: GymInventory, undo?: string) => void;
}

const sortPlates = (ps: PlateStock[]) => [...ps].sort((a, b) => b.weight - a.weight);
const round2 = (x: number) => Math.round(x * 100) / 100;

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm font-semibold text-muted uppercase mb-2">{children}</h2>;
}

export function InventoryEditor({ inventory: inv, appUnit, onChange }: InventoryEditorProps) {
  const pu = inv.plateUnit;
  const [newPlate, setNewPlate] = useState<number | undefined>();
  const [plateError, setPlateError] = useState<string | null>(null);
  const [barEdit, setBarEdit] = useState<{ bar: Bar | null; name: string; weight?: number } | null>(null);

  const setPlates = (plates: PlateStock[], undo?: string) => onChange({ ...inv, plates: sortPlates(plates) }, undo);
  const patchPlate = (i: number, patch: Partial<PlateStock>) => setPlates(inv.plates.map((p, k) => (k === i ? { ...p, ...patch } : p)));

  const addPlate = () => {
    const w = newPlate !== undefined ? round2(newPlate) : undefined;
    if (w === undefined || !(w > 0) || w > 1000) return setPlateError('Enter a plate weight.');
    if (inv.plates.some((p) => Math.abs(p.weight - w) < 0.001)) return setPlateError(`There are already ${formatNumber(w)} ${pu} plates.`);
    setPlates([...inv.plates, { weight: w, pairs: null }]);
    setNewPlate(undefined);
    setPlateError(null);
  };

  const switchUnit = (u: Unit) => {
    if (u === pu) return;
    onChange({ ...inv, plateUnit: u, plates: standardPlates(u) }, `Switched to standard ${u} plates. Check the bar weights.`);
  };

  const saveBar = () => {
    if (!barEdit || barEdit.weight === undefined || !(barEdit.weight > 0)) return;
    const bar: Bar = { id: barEdit.bar?.id ?? newId(), name: barEdit.name.trim() || 'Bar', weightKg: unitToKg(barEdit.weight, pu) };
    // An unchanged weight keeps its exact stored value (a 45 lb bar is 20.4116 kg).
    if (barEdit.bar && Math.abs(barInUnit(barEdit.bar, pu) - barEdit.weight) < 0.005) bar.weightKg = barEdit.bar.weightKg;
    const bars = barEdit.bar ? inv.bars.map((b) => (b.id === bar.id ? bar : b)) : [...inv.bars, bar];
    onChange({ ...inv, bars });
    setBarEdit(null);
  };

  const removeBar = (id: string) => {
    const bars = inv.bars.filter((b) => b.id !== id);
    if (!bars.length) return;
    const gone = inv.bars.find((b) => b.id === id);
    onChange({ ...inv, bars, defaultBarId: inv.defaultBarId === id ? bars[0].id : inv.defaultBarId }, `Removed ${gone?.name || 'bar'}`);
    setBarEdit(null);
  };

  const equivalent = (x: number) => (pu === appUnit ? null : `${formatNumber(Math.round(kgToUnit(unitToKg(x, pu), appUnit) * 10) / 10)} ${appUnit}`);

  return (
    <div className="flex flex-col gap-4">
      <section>
        <SectionTitle>Plates</SectionTitle>
        <Card>
          <div className="flex items-center gap-3 px-3 min-h-[52px] py-2 border-b border-border">
            <div className="flex-1">
              <p className="text-sm">Plate unit</p>
              <p className="text-xs text-muted">What the plates are marked in</p>
            </div>
            <div className="flex bg-surface-2 rounded p-1 gap-1" role="radiogroup" aria-label="Plate unit">
              {(['kg', 'lb'] as const).map((u) => (
                <button key={u} type="button" role="radio" aria-checked={pu === u} onClick={() => switchUnit(u)}
                  className={`px-4 min-h-[36px] rounded text-sm ${pu === u ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`}>{u}</button>
              ))}
            </div>
          </div>

          {inv.plates.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted border-b border-border">No plates, so the calculator can only use the bar. Add the plates this gym has below.</p>
          ) : (
            <>
              <div aria-hidden className="flex items-center gap-1.5 px-3 pt-2 text-xs text-muted">
                <span className="flex-1">Plate</span>
                <span className="w-[124px] text-center">Pairs</span>
                <span className="w-12 text-center">No limit</span>
                <span className="w-11" />
              </div>
              <ul>
                {inv.plates.map((p, i) => {
                  const label = `${formatNumber(p.weight)} ${pu}`;
                  return (
                    <li key={`${p.weight}-${i}`} className="flex items-center gap-1.5 px-3 min-h-[52px] border-b border-border">
                      <span className="flex-1 min-w-0 font-semibold tabular truncate">{label}</span>
                      {p.pairs === null ? (
                        <span className="w-[124px] text-center text-sm text-muted">Unlimited</span>
                      ) : (
                        <span className="w-[124px] flex items-center justify-between" role="group" aria-label={`${label} pairs`}>
                          <button type="button" aria-label={`One pair fewer of ${label}`} disabled={p.pairs <= 0} onClick={() => patchPlate(i, { pairs: Math.max(0, p.pairs! - 1) })}
                            className="w-11 h-11 rounded-[10px] border border-border-strong bg-surface-2 flex items-center justify-center disabled:opacity-40"><IconMinus size={16} /></button>
                          <span className="w-8 text-center font-semibold tabular" aria-live="polite">{p.pairs}</span>
                          <button type="button" aria-label={`One more pair of ${label}`} disabled={p.pairs >= MAX_PAIRS} onClick={() => patchPlate(i, { pairs: Math.min(MAX_PAIRS, p.pairs! + 1) })}
                            className="w-11 h-11 rounded-[10px] border border-border-strong bg-surface-2 flex items-center justify-center disabled:opacity-40"><IconPlus size={16} /></button>
                        </span>
                      )}
                      <Toggle label={`Unlimited ${label} plates`} checked={p.pairs === null} onChange={(on) => patchPlate(i, { pairs: on ? null : 2 })} />
                      <button type="button" aria-label={`Remove ${label} plates`} onClick={() => setPlates(inv.plates.filter((_, k) => k !== i), `Removed ${label} plates`)}
                        className="w-11 h-11 flex items-center justify-center text-muted shrink-0"><IconClose size={18} /></button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          <form className="flex items-center gap-2 px-3 py-2" onSubmit={(e) => { e.preventDefault(); addPlate(); }}>
            <div className="w-24"><NumberInput aria-label={`New plate weight (${pu})`} placeholder={pu === 'lb' ? '2.5' : '0.5'} value={newPlate} onChange={(v) => { setNewPlate(v); setPlateError(null); }} /></div>
            <span className="text-muted text-sm">{pu}</span>
            <Button type="submit" className="ml-auto">Add plate</Button>
          </form>
          {plateError && <p role="alert" className="px-3 pb-2 text-sm text-danger">{plateError}</p>}
        </Card>
        <div className="flex mt-2">
          <Button variant="ghost" className="!px-0" onClick={() => setPlates(standardPlates(pu), `Reset to standard ${pu} plates`)}>Reset to standard {pu} plates</Button>
        </div>
      </section>

      <section>
        <SectionTitle>Bars</SectionTitle>
        <Card>
          <ul role="radiogroup" aria-label="Default bar">
            {inv.bars.map((b) => {
              const w = barInUnit(b, pu);
              const eq = equivalent(w);
              const isDefault = b.id === inv.defaultBarId;
              return (
                <li key={b.id} className="flex items-center gap-2 px-3 min-h-[56px] border-b border-border last:border-0">
                  <button type="button" role="radio" aria-checked={isDefault} onClick={() => onChange({ ...inv, defaultBarId: b.id })}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left min-h-[44px]">
                    <span aria-hidden className={`w-6 h-6 rounded-full border-[1.5px] flex items-center justify-center shrink-0 ${isDefault ? 'bg-accent border-accent text-accent-contrast' : 'border-border-strong'}`}>
                      {isDefault && <IconCheck size={14} />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">{b.name || 'Bar'}</span>
                      <span className="block text-xs text-muted tabular">{formatNumber(w)} {pu}{eq ? ` = ${eq}` : ''}{isDefault ? ' · default' : ''}</span>
                    </span>
                  </button>
                  <Button variant="ghost" className="!px-2.5" aria-label={`Edit ${b.name || 'bar'}`} onClick={() => setBarEdit({ bar: b, name: b.name, weight: w })}><IconEdit size={18} /></Button>
                </li>
              );
            })}
          </ul>
        </Card>
        <p className="text-xs text-muted mt-2">The default bar is used unless you pick another in the plate calculator; Jim remembers that choice per exercise at this gym.</p>
        <div className="flex mt-2">
          <Button onClick={() => setBarEdit({ bar: null, name: '', weight: undefined })}>+ Add bar</Button>
        </div>
      </section>

      <Sheet open={!!barEdit} title={barEdit?.bar ? 'Edit bar' : 'Add bar'} onClose={() => setBarEdit(null)}
        footer={<Button variant="primary" className="flex-1" disabled={!barEdit || barEdit.weight === undefined || !(barEdit.weight > 0)} onClick={saveBar}>Save</Button>}>
        {barEdit && (
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); saveBar(); }}>
            <label className="flex flex-col gap-1 text-sm">
              Name
              <input className={inputClass} placeholder="e.g. EZ curl bar" value={barEdit.name} autoFocus={!barEdit.bar} onChange={(e) => setBarEdit({ ...barEdit, name: e.target.value })} />
            </label>
            <div className="flex items-center gap-2">
              <div className="w-24"><NumberInput aria-label={`Bar weight (${pu})`} value={barEdit.weight} onChange={(v) => setBarEdit({ ...barEdit, weight: v })} /></div>
              <span className="text-muted text-sm">{pu}</span>
              {barEdit.weight !== undefined && barEdit.weight > 0 && equivalent(barEdit.weight) && <span className="text-muted text-sm tabular">= {equivalent(barEdit.weight)}</span>}
            </div>
            {barEdit.bar && inv.bars.length > 1 && (
              <Button variant="ghost" className="!text-danger self-start" onClick={() => removeBar(barEdit.bar!.id)}>Remove bar</Button>
            )}
            {barEdit.bar && inv.bars.length === 1 && <p className="text-xs text-muted">A gym needs at least one bar.</p>}
          </form>
        )}
      </Sheet>
    </div>
  );
}
