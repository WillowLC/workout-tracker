// Insights the user chose to hide on "What works for you" (Phase 11). Stored
// in meta (hiddenInsights) and in backups (appState.hiddenInsights). Each
// entry is the analysis source and the insight ID, so hiding a demo insight
// never hides the same kind of insight in your own data, and "Clear demo
// data" can drop the demo ones.

export type HiddenSource = 'real' | 'demo';

/** Kept at most (oldest dropped first). */
export const HIDDEN_INSIGHTS_MAX = 200;

const MAX_LEN = 200;

export const hiddenInsightKey = (source: HiddenSource, insightId: string) => `${source}:${insightId}`;

export function isInsightHidden(hidden: readonly string[] | undefined, source: HiddenSource, insightId: string): boolean {
  return !!hidden?.includes(hiddenInsightKey(source, insightId));
}

/** Well-formed entries only ("real:…" or "demo:…"), once each, at most HIDDEN_INSIGHTS_MAX. Undefined when it isn't a list. */
export function sanitizeHiddenInsights(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = [...new Set(raw.filter((x): x is string => typeof x === 'string' && x.length <= MAX_LEN && /^(real|demo):\S/.test(x)))];
  return out.slice(-HIDDEN_INSIGHTS_MAX);
}

export function hideInsight(hidden: readonly string[] | undefined, source: HiddenSource, insightId: string): string[] {
  const key = hiddenInsightKey(source, insightId);
  return [...(hidden ?? []).filter((k) => k !== key), key].slice(-HIDDEN_INSIGHTS_MAX);
}

export function unhideInsight(hidden: readonly string[] | undefined, source: HiddenSource, insightId: string): string[] {
  const key = hiddenInsightKey(source, insightId);
  return (hidden ?? []).filter((k) => k !== key);
}

/** Merge mode: hidden on either side stays hidden. */
export function mergeHiddenInsights(cur: readonly string[] | undefined, inc: readonly string[] | undefined): string[] | undefined {
  if (!cur && !inc) return undefined;
  return sanitizeHiddenInsights([...(cur ?? []), ...(inc ?? [])]);
}

/** "Clear demo data": only your own hidden insights stay. */
export const withoutDemoHidden = (hidden: readonly string[] | undefined) => (hidden ?? []).filter((k) => !k.startsWith('demo:'));
