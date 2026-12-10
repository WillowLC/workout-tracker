// The Workout tab's two-column tile grid. Normally the tiles are just tiles;
// a long press (or "Customise") switches to edit mode, where every tile can be
// dragged anywhere (touch: press and hold, then drag; mouse; or keyboard:
// Space to pick up, arrows to move, Space to drop), removed, or made wide or
// small.
import { useRef, useState, type ReactNode } from 'react';
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors,
  type Announcements, type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { canResize, moveTile, type HomeTile, type TileKind } from '../../domain/homeLayout';
import { IconExpand, IconMinus, IconShrink } from '../../components/icons';
import { TILE_INFO } from './tileInfo';

const LONG_PRESS_MS = 500;
const span = (t: HomeTile) => (t.size === 'wide' ? 'col-span-2' : 'col-span-1');
// React 18's types don't know `inert` yet; an empty string turns it on.
const inert = { inert: '' } as Record<string, string>;

interface GridProps {
  layout: HomeTile[];
  editing: boolean;
  render: (t: HomeTile) => ReactNode;
  onChange: (layout: HomeTile[]) => void;
  onRemove: (kind: TileKind) => void;
  onToggleSize: (kind: TileKind) => void;
  /** A tile was pressed and held: start customising. */
  onLongPress: () => void;
}

export function TileGrid(p: GridProps) {
  return p.editing ? <EditGrid {...p} /> : <ViewGrid {...p} />;
}

/**
 * Tiles as they are, plus press-and-hold to start customising. Packed densely,
 * so a tile with nothing to show today doesn't leave a hole.
 */
function ViewGrid({ layout, render, onLongPress }: GridProps) {
  const timer = useRef<number>();
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => { window.clearTimeout(timer.current); start.current = null; };
  return (
    <div
      className="grid grid-cols-2 grid-flow-row-dense gap-2.5 select-none [-webkit-touch-callout:none]"
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          fired.current = true;
          start.current = null;
          navigator.vibrate?.(10);
          onLongPress();
        }, LONG_PRESS_MS);
      }}
      onPointerMove={(e) => {
        if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) cancel();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => { if (fired.current || start.current) e.preventDefault(); }}
      // The click that ends a long press must not also open the tile.
      onClickCapture={(e) => { if (fired.current) { e.preventDefault(); e.stopPropagation(); fired.current = false; } }}
    >
      {layout.map((t) => (
        <div key={t.kind} data-tile={t.kind} className={`${span(t)} min-w-0 empty:hidden`}>{render(t)}</div>
      ))}
    </div>
  );
}

function EditGrid({ layout, render, onChange, onRemove, onToggleSize }: GridProps) {
  const [dragging, setDragging] = useState<TileKind | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    // Hold briefly before a drag starts, so a quick swipe still scrolls the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const name = (id: string | number) => TILE_INFO[id as TileKind]?.name ?? String(id);
  const pos = (id: string | number) => layout.findIndex((t) => t.kind === id) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${name(active.id)}, position ${pos(active.id)} of ${layout.length}.`,
    onDragOver: ({ active, over }) => (over ? `${name(active.id)} is over position ${pos(over.id)} of ${layout.length}.` : `${name(active.id)} is no longer over a position.`),
    onDragEnd: ({ active, over }) => (over ? `Dropped ${name(active.id)} at position ${pos(over.id)} of ${layout.length}.` : `Dropped ${name(active.id)}.`),
    onDragCancel: ({ active }) => `Moving ${name(active.id)} was cancelled.`,
  };
  const onDragStart = (e: DragStartEvent) => { setDragging(e.active.id as TileKind); navigator.vibrate?.(10); };
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    if (!e.over || e.active.id === e.over.id) return;
    onChange(moveTile(layout, layout.findIndex((t) => t.kind === e.active.id), layout.findIndex((t) => t.kind === e.over!.id)));
  };
  const active = dragging ? layout.find((t) => t.kind === dragging) : undefined;
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}
      accessibility={{ announcements, screenReaderInstructions: { draggable: 'To move a tile, press Space or Enter to pick it up, use the arrow keys to move it, then press Space or Enter to drop it, or Escape to cancel.' } }}>
      <SortableContext items={layout.map((t) => t.kind)} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-2 gap-2.5">
          {layout.map((t, i) => (
            <EditTile key={t.kind} tile={t} index={i} count={layout.length} render={render} onRemove={onRemove} onToggleSize={onToggleSize}
              onMove={(to) => onChange(moveTile(layout, i, to))} />
          ))}
        </div>
      </SortableContext>
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }}>
        {active && (
          <div className="tile-editing rounded-tile shadow-2xl scale-[1.03] cursor-grabbing">
            <div {...inert} className="tile-clip pointer-events-none">{render(active)}</div>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function EditTile({ tile, index, count, render, onRemove, onToggleSize, onMove }: {
  tile: HomeTile; index: number; count: number; render: (t: HomeTile) => ReactNode;
  onRemove: (k: TileKind) => void; onToggleSize: (k: TileKind) => void; onMove: (to: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: tile.kind });
  const info = TILE_INFO[tile.kind];
  const fallback = 'sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bottom-2 focus:px-3 focus:min-h-[36px] focus:rounded-full focus:bg-surface-2 focus:text-sm focus:font-semibold';
  return (
    <div ref={setNodeRef} data-tile={tile.kind} style={{ transform: CSS.Translate.toString(transform), transition }} className={`${span(tile)} relative min-w-0 ${isDragging ? 'z-10' : ''}`}>
      <div
        {...attributes}
        {...listeners}
        aria-roledescription="movable tile"
        aria-label={`${info.name}, ${tile.size}, position ${index + 1} of ${count}`}
        className={`tile-editing h-full rounded-tile cursor-grab outline-offset-2 ${isDragging ? 'opacity-30' : 'tile-wiggle'}`}
        style={{ animationDelay: `${-(index % 4) * 0.08}s` }}
      >
        <div {...inert} className="tile-clip h-full pointer-events-none">{render(tile)}</div>
      </div>
      {!isDragging && (
        <>
          <button type="button" onClick={() => onRemove(tile.kind)} aria-label={`Remove ${info.name}`} title={`Remove ${info.name}`}
            className="absolute -top-3 -left-3 z-10 w-11 h-11 flex items-center justify-center">
            <span className="w-7 h-7 rounded-full bg-text text-bg flex items-center justify-center shadow-md"><IconMinus size={16} /></span>
          </button>
          {canResize(tile.kind) && (
            <button type="button" onClick={() => onToggleSize(tile.kind)} aria-label={tile.size === 'small' ? `Make ${info.name} wide` : `Make ${info.name} small`}
              title={tile.size === 'small' ? 'Make wide' : 'Make small'} className="absolute -bottom-3 -right-3 z-10 w-11 h-11 flex items-center justify-center">
              <span className="w-8 h-8 rounded-full bg-surface-2 border border-border-strong text-text flex items-center justify-center shadow-md">
                {tile.size === 'small' ? <IconExpand size={18} /> : <IconShrink size={18} />}
              </span>
            </button>
          )}
          {/* Screen-reader and switch users: move without dragging. Visible when focused. */}
          {index > 0 && <button type="button" onClick={() => onMove(index - 1)} className={`${fallback} focus:left-2`}>Move {info.name} earlier</button>}
          {index < count - 1 && <button type="button" onClick={() => onMove(index + 1)} className={`${fallback} focus:right-2`}>Move {info.name} later</button>}
        </>
      )}
    </div>
  );
}
