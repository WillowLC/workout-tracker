import { useMemo, useRef, useState, type MouseEvent } from 'react';
import type { BodyPart, Equipment, Exercise, Muscle } from '../domain/types';
import { BODY_PARTS, EQUIPMENT } from '../domain/types';
import { alphaSections, filterExercises } from '../domain/search';
import { BODY_PART_MUSCLES, MUSCLE_LABELS } from '../domain/muscles';
import { FilterMenu, type FilterMenuItem } from './FilterMenu';
import { Chip, EmptyState } from './ui';
import { ExerciseThumb } from './ExerciseThumb';
import { exerciseMedia } from '../db/exerciseMedia';
import { IconCheck, IconChevronDown } from './icons';

export interface ExerciseListProps {
  exercises: Exercise[];
  recentIds?: string[];
  selectedIds?: string[];
  multiSelect?: boolean;
  onPick: (e: Exercise) => void;
  onCreate?: (name: string) => void;
  showArchivedToggle?: boolean;
}

/** Searchable, filterable, alphabetical exercise list with a "Recent" section. */
export function ExerciseList({ exercises, recentIds = [], selectedIds = [], multiSelect, onPick, onCreate, showArchivedToggle }: ExerciseListProps) {
  const [query, setQuery] = useState('');
  const [bodyParts, setBodyParts] = useState<BodyPart[]>([]);
  const [muscles, setMuscles] = useState<Muscle[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [menu, setMenu] = useState<{ which: 'body' | 'equip'; left: number; top: number } | null>(null);
  const headerRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(
    () => filterExercises(exercises, { query, bodyParts, equipment, muscles, includeArchived: showArchived }),
    [exercises, query, bodyParts, equipment, muscles, showArchived],
  );
  const hasFilters = !!query.trim() || bodyParts.length > 0 || equipment.length > 0;
  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const recent = hasFilters ? [] : recentIds.map((id) => byId.get(id)).filter((e): e is Exercise => !!e && !e.archived);
  const sections = hasFilters && query.trim() ? [['Results', filtered] as [string, Exercise[]]] : alphaSections(filtered);
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  // Filter dropdowns open under their chip, placed in the header (the chip row scrolls sideways).
  const openMenu = (which: 'body' | 'equip', e: MouseEvent<HTMLElement>) => {
    if (menu?.which === which) return setMenu(null);
    const head = headerRef.current!.getBoundingClientRect();
    const chip = e.currentTarget.getBoundingClientRect();
    setMenu({ which, left: Math.max(16, Math.min(chip.left - head.left, head.width - 272 - 16)), top: chip.bottom - head.top + 6 });
  };
  const toggleBodyPart = (b: BodyPart) => {
    if (bodyParts.includes(b)) setMuscles(muscles.filter((m) => !BODY_PART_MUSCLES[b]?.includes(m)));
    setBodyParts(toggle(bodyParts, b));
  };
  const bodyItems: FilterMenuItem[] = BODY_PARTS.map((b) => {
    const options = BODY_PART_MUSCLES[b];
    const picked = options?.filter((m) => muscles.includes(m)) ?? [];
    return {
      key: b, label: b, checked: bodyParts.includes(b), onToggle: () => toggleBodyPart(b),
      hint: options && bodyParts.includes(b) ? (picked.length ? `${picked.length} of ${options.length}` : 'All') : undefined,
      children: options?.map((m) => ({ key: m, label: MUSCLE_LABELS[m], checked: muscles.includes(m), onToggle: () => setMuscles(toggle(muscles, m)) })),
    };
  });
  const bodyLabel = (() => {
    if (!bodyParts.length) return 'Body part';
    if (bodyParts.length > 1) return `${bodyParts.length} body parts`;
    const picked = (BODY_PART_MUSCLES[bodyParts[0]] ?? []).filter((m) => muscles.includes(m));
    return picked.length === 1 ? MUSCLE_LABELS[picked[0]] : picked.length ? `${bodyParts[0]} (${picked.length})` : bodyParts[0];
  })();
  const equipLabel = !equipment.length ? 'Equipment' : equipment.length === 1 ? equipment[0] : `Equipment (${equipment.length})`;


  const row = (e: Exercise, keyPrefix = '') => {
    const selected = selectedIds.includes(e.id);
    return (
      <li key={keyPrefix + e.id}>
        <button
          type="button"
          onClick={() => onPick(e)}
          aria-pressed={multiSelect ? selected : undefined}
          className={`w-full text-left px-4 py-2 flex items-center gap-3 border-b border-divider ${selected ? 'bg-accent-tint' : ''}`}
        >
          <ExerciseThumb name={e.name} src={exerciseMedia(e.id)?.thumb} />
          <span className="flex-1 min-w-0 flex flex-col gap-[3px]">
            <span className="block truncate text-base font-semibold">{e.name}{e.archived ? ' (archived)' : ''}</span>
            <span className="block text-[13px] text-muted">{e.bodyPart} · {e.equipment}{e.isCustom ? ' · Custom' : ''}</span>
          </span>
          {multiSelect && (
            <span aria-hidden className={`w-[26px] h-[26px] flex-none rounded-full flex items-center justify-center text-[13px] font-black ${selected ? 'bg-accent text-accent-contrast' : 'border-[1.5px] border-border-control'}`}>
              {selected && <IconCheck size={15} />}
            </span>
          )}
        </button>
      </li>
    );
  };

  const sectionHeader = (label: string) => (
    <h3 className="px-4 py-1.5 bg-section text-[11px] font-extrabold uppercase tracking-[.08em] text-muted">{label}</h3>
  );

  return (
    <div className="flex flex-col">
      <div ref={headerRef} className="px-4 pt-1 pb-3 flex flex-col gap-2.5 sticky top-0 bg-bg z-10">
        <div className="relative">
          <span aria-hidden className="absolute left-3.5 top-1/2 -translate-y-1/2 w-[13px] h-[13px] rounded-full border-2 border-ghost" />
          <input type="search" aria-label="Search exercises" placeholder="Search exercises" value={query} onChange={(e) => setQuery(e.target.value)}
            className="w-full h-11 pl-[37px] pr-3.5 rounded-[12px] bg-surface border border-border text-base focus:outline-none focus:border-accent-line" />
        </div>
        <div className="flex gap-2 overflow-x-auto">
          <Chip selected={bodyParts.length > 0 || menu?.which === 'body'} onClick={(e) => openMenu('body', e)}>
            <span className="inline-flex items-center gap-1">{bodyLabel} <IconChevronDown size={14} className={`transition-transform ${menu?.which === 'body' ? 'rotate-180' : ''}`} /></span>
          </Chip>
          <Chip selected={equipment.length > 0 || menu?.which === 'equip'} onClick={(e) => openMenu('equip', e)}>
            <span className="inline-flex items-center gap-1">{equipLabel} <IconChevronDown size={14} className={`transition-transform ${menu?.which === 'equip' ? 'rotate-180' : ''}`} /></span>
          </Chip>
          {(bodyParts.length > 0 || equipment.length > 0) && <Chip onClick={() => { setBodyParts([]); setMuscles([]); setEquipment([]); }}>Clear</Chip>}
          {showArchivedToggle && <Chip selected={showArchived} onClick={() => setShowArchived(!showArchived)}>Archived</Chip>}
        </div>
        {menu?.which === 'body' && (
          <FilterMenu label="Body part filter" anyLabel="Any body part" items={bodyItems} left={menu.left} top={menu.top}
            onAny={() => { setBodyParts([]); setMuscles([]); }} onClose={() => setMenu(null)} />
        )}
        {menu?.which === 'equip' && (
          <FilterMenu label="Equipment filter" anyLabel="Any equipment" left={menu.left} top={menu.top}
            items={EQUIPMENT.map((q) => ({ key: q, label: q, checked: equipment.includes(q), onToggle: () => setEquipment(toggle(equipment, q)) }))}
            onAny={() => setEquipment([])} onClose={() => setMenu(null)} />
        )}
      </div>
      {recent.length > 0 && (
        <section>
          {sectionHeader('Recently used')}
          <ul>{recent.map((e) => row(e, 'r-'))}</ul>
        </section>
      )}
      {sections.map(([letter, list]) => (
        <section key={letter}>
          {sectionHeader(letter)}
          <ul>{list.map((e) => row(e))}</ul>
        </section>
      ))}
      {filtered.length === 0 && (
        <EmptyState
          title="No exercises found"
          message={onCreate ? 'Try a different search, or create it as a custom exercise.' : 'Try a different search or clear the filters.'}
          action={onCreate && query.trim() ? <button type="button" className="underline" onClick={() => onCreate(query.trim())}>Create “{query.trim()}”</button> : undefined}
        />
      )}
    </div>
  );
}
