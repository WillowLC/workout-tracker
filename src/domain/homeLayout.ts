// The Workout tab is a grid of tiles the user arranges: which tiles show, in
// what order, and whether each takes half the width ("small") or all of it
// ("wide"). Saved as one list in meta (homeTiles); a tile not in the list is
// hidden and can be added back from "Add tile".

export const TILE_KINDS = [
  'today', 'week', 'streak', 'recap', 'prs', 'sets', 'rested', 'gym', 'mainLift', 'lastWorkout',
  'volume', 'intensity', 'pushPull', 'tomorrow', 'time', 'calendar', 'plateau', 'rhythm', 'backup',
  'allTime', 'quote', 'templates', 'bodyweight', 'insights',
] as const;
export type TileKind = (typeof TILE_KINDS)[number];
export type TileSize = 'small' | 'wide';

export interface HomeTile {
  kind: TileKind;
  size: TileSize;
}

/** Sizes each tile can take; the first is its default. */
export const TILE_SIZES: Record<TileKind, readonly TileSize[]> = {
  today: ['wide'],
  week: ['small', 'wide'],
  streak: ['small', 'wide'],
  recap: ['small', 'wide'],
  prs: ['small', 'wide'],
  sets: ['wide', 'small'],
  rested: ['small', 'wide'],
  gym: ['small', 'wide'],
  mainLift: ['wide', 'small'],
  lastWorkout: ['wide', 'small'],
  volume: ['wide', 'small'],
  intensity: ['small', 'wide'],
  pushPull: ['small', 'wide'],
  tomorrow: ['small', 'wide'],
  time: ['small', 'wide'],
  calendar: ['wide', 'small'],
  plateau: ['wide', 'small'],
  rhythm: ['small', 'wide'],
  backup: ['small', 'wide'],
  allTime: ['wide', 'small'],
  quote: ['wide', 'small'],
  templates: ['wide'],
  bodyweight: ['small', 'wide'],
  insights: ['wide', 'small'],
};

/** The layout a new user starts with (and "Reset to default"). */
export const DEFAULT_LAYOUT: readonly HomeTile[] = (
  ['today', 'week', 'streak', 'recap', 'prs', 'sets', 'rested', 'gym', 'bodyweight', 'mainLift', 'lastWorkout', 'volume', 'intensity',
    'pushPull', 'tomorrow', 'time', 'calendar', 'plateau', 'rhythm', 'backup', 'allTime', 'quote', 'templates'] as TileKind[]
).map((kind) => ({ kind, size: TILE_SIZES[kind][0] }));

/** Tiles a new user doesn't see, offered in "Add tile" after the default ones. */
export const OPTIONAL_TILES: readonly TileKind[] = ['insights'];

const isKind = (v: unknown): v is TileKind => typeof v === 'string' && (TILE_KINDS as readonly string[]).includes(v);

/** The saved layout, or the default when nothing (valid) was saved. */
export function resolveLayout(saved: HomeTile[] | undefined): HomeTile[] {
  return saved ? saved : DEFAULT_LAYOUT.map((t) => ({ ...t }));
}

/**
 * Keep only well-formed tiles from untrusted data (meta, backups): known
 * kinds, once each, in a size that kind allows. Undefined when it isn't a list.
 */
export function sanitizeLayout(raw: unknown): HomeTile[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<TileKind>();
  const out: HomeTile[] = [];
  for (const t of raw) {
    if (typeof t !== 'object' || t === null) continue;
    const { kind, size } = t as Record<string, unknown>;
    if (!isKind(kind) || seen.has(kind)) continue;
    seen.add(kind);
    out.push({ kind, size: TILE_SIZES[kind].includes(size as TileSize) ? (size as TileSize) : TILE_SIZES[kind][0] });
  }
  return out;
}

/** Tiles not on the home screen: the default ones in default order, then the optional ones. */
export function hiddenTiles(layout: HomeTile[]): TileKind[] {
  const shown = new Set(layout.map((t) => t.kind));
  return [...DEFAULT_LAYOUT.map((t) => t.kind), ...OPTIONAL_TILES].filter((k) => !shown.has(k));
}

export function moveTile(layout: HomeTile[], from: number, to: number): HomeTile[] {
  if (from === to || from < 0 || from >= layout.length) return layout;
  const out = [...layout];
  const [t] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, t);
  return out;
}

export function removeTile(layout: HomeTile[], kind: TileKind): HomeTile[] {
  return layout.filter((t) => t.kind !== kind);
}

/** Add a hidden tile in its default size, at `at` (default: the end). No-op when it's already there. */
export function addTile(layout: HomeTile[], kind: TileKind, at = layout.length): HomeTile[] {
  if (layout.some((t) => t.kind === kind)) return layout;
  const out = [...layout];
  out.splice(Math.max(0, Math.min(at, out.length)), 0, { kind, size: TILE_SIZES[kind][0] });
  return out;
}

export function canResize(kind: TileKind): boolean {
  return TILE_SIZES[kind].length > 1;
}

/** Small becomes wide and back, for tiles that allow both. */
export function toggleTileSize(layout: HomeTile[], kind: TileKind): HomeTile[] {
  if (!canResize(kind)) return layout;
  return layout.map((t) => (t.kind === kind ? { ...t, size: t.size === 'small' ? 'wide' : 'small' } : t));
}

export function isDefaultLayout(layout: HomeTile[]): boolean {
  return layout.length === DEFAULT_LAYOUT.length && layout.every((t, i) => t.kind === DEFAULT_LAYOUT[i].kind && t.size === DEFAULT_LAYOUT[i].size);
}
