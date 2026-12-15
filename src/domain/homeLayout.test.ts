import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LAYOUT, OPTIONAL_TILES, TILE_KINDS, TILE_SIZES, addTile, canResize, hiddenTiles, isDefaultLayout, moveTile, removeTile,
  resolveLayout, sanitizeLayout, toggleTileSize, type HomeTile,
} from './homeLayout';

const kinds = (l: HomeTile[]) => l.map((t) => t.kind);

describe('home layout', () => {
  it('default layout shows every tile but the optional ones once, in its default size', () => {
    expect(new Set(kinds([...DEFAULT_LAYOUT])).size).toBe(TILE_KINDS.length - OPTIONAL_TILES.length);
    for (const k of OPTIONAL_TILES) expect(kinds([...DEFAULT_LAYOUT])).not.toContain(k);
    expect(new Set([...kinds([...DEFAULT_LAYOUT]), ...OPTIONAL_TILES]).size).toBe(TILE_KINDS.length);
    for (const t of DEFAULT_LAYOUT) expect(t.size).toBe(TILE_SIZES[t.kind][0]);
    expect(DEFAULT_LAYOUT[0].kind).toBe('today');
  });

  it('resolves to a copy of the default until something is saved, and keeps an empty layout', () => {
    const a = resolveLayout(undefined);
    expect(isDefaultLayout(a)).toBe(true);
    a[0].size = 'small';
    expect(DEFAULT_LAYOUT[0].size).toBe('wide');
    expect(resolveLayout([])).toEqual([]);
  });

  it('moves a tile to any position', () => {
    const l: HomeTile[] = [{ kind: 'week', size: 'small' }, { kind: 'streak', size: 'small' }, { kind: 'prs', size: 'small' }];
    expect(kinds(moveTile(l, 0, 2))).toEqual(['streak', 'prs', 'week']);
    expect(kinds(moveTile(l, 2, 0))).toEqual(['prs', 'week', 'streak']);
    expect(moveTile(l, 1, 1)).toBe(l);
    expect(moveTile(l, 5, 0)).toBe(l);
  });

  it('removes and adds back, never twice', () => {
    const l = removeTile([...DEFAULT_LAYOUT], 'quote');
    expect(hiddenTiles(l)).toEqual(['quote', 'insights']);
    const back = addTile(l, 'quote', 1);
    expect(back[1]).toEqual({ kind: 'quote', size: 'wide' });
    expect(addTile(back, 'quote')).toBe(back);
    expect(hiddenTiles(back)).toEqual(['insights']);
    // "What works for you" is hidden by default, offered in Add tile, wide first.
    expect(hiddenTiles([...DEFAULT_LAYOUT])).toEqual(['insights']);
    const withInsights = addTile([...DEFAULT_LAYOUT], 'insights');
    expect(withInsights[withInsights.length - 1]).toEqual({ kind: 'insights', size: 'wide' });
    expect(hiddenTiles(withInsights)).toEqual([]);
    expect(sanitizeLayout(withInsights)).toEqual(withInsights);
    expect(kinds(addTile([], 'gym'))).toEqual(['gym']);
  });

  it('toggles between small and wide only where both are allowed', () => {
    const l: HomeTile[] = [{ kind: 'week', size: 'small' }, { kind: 'today', size: 'wide' }];
    expect(toggleTileSize(l, 'week')[0].size).toBe('wide');
    expect(toggleTileSize(toggleTileSize(l, 'week'), 'week')[0].size).toBe('small');
    expect(canResize('today')).toBe(false);
    expect(toggleTileSize(l, 'today')).toBe(l);
  });

  it('sanitizes saved layouts: drops unknown and repeated tiles, fixes sizes', () => {
    expect(sanitizeLayout('nope')).toBeUndefined();
    expect(sanitizeLayout([
      { kind: 'week', size: 'wide' },
      { kind: 'week', size: 'small' },
      { kind: 'confetti', size: 'small' },
      { kind: 'today', size: 'small' },
      { kind: 'gym' },
      null,
      'prs',
    ])).toEqual([{ kind: 'week', size: 'wide' }, { kind: 'today', size: 'wide' }, { kind: 'gym', size: 'small' }]);
  });
});

describe('home layout in backups', () => {
  it('is kept when well formed and cleaned when not', async () => {
    const { sanitizeAppState, mergeAppState } = await import('./backup');
    expect(sanitizeAppState({ homeTiles: [{ kind: 'gym', size: 'wide' }, { kind: 'nope' }] })?.homeTiles).toEqual([{ kind: 'gym', size: 'wide' }]);
    expect(sanitizeAppState({ homeTiles: 'x' })?.homeTiles).toBeUndefined();
    const mine: HomeTile[] = [{ kind: 'week', size: 'small' }];
    const theirs: HomeTile[] = [{ kind: 'gym', size: 'small' }];
    expect(mergeAppState({ homeTiles: mine }, { homeTiles: theirs }).homeTiles).toBe(mine);
    expect(mergeAppState({}, { homeTiles: theirs }).homeTiles).toBe(theirs);
  });
});
