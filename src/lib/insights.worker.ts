// Web Worker for "What works for you" (Phase 11): runs the insights engine off
// the main thread, so opening the screen never blocks navigation or a tap.
// One message in (InsightsInput with a request ID), one out. Invariant
// failures caught in here (suppressed insights) are sent back with the result,
// so the main thread can put them in the error log like any other.
import { computeInsights, type InsightsInput, type InsightsView } from './insightsCompute';
import { setInvariantReporter, type InvariantFailure } from './invariants';

export type InsightsRequest = { id: number; input: InsightsInput };
export type InsightsResponse =
  | { id: number; view: InsightsView; failures: InvariantFailure[] }
  | { id: number; error: string; failures: InvariantFailure[] };

const ctx = self as unknown as { onmessage: ((e: MessageEvent<InsightsRequest>) => void) | null; postMessage: (m: InsightsResponse) => void };

ctx.onmessage = (e) => {
  const { id, input } = e.data;
  const failures: InvariantFailure[] = [];
  const done = setInvariantReporter((f) => failures.push(f));
  try {
    ctx.postMessage({ id, view: computeInsights(input), failures });
  } catch (err) {
    ctx.postMessage({ id, error: err instanceof Error ? `${err.name}: ${err.message}` : String(err), failures });
  } finally {
    done();
  }
};
