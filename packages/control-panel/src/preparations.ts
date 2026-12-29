// One ordered list of everything the panel prepares before an app can run or be packaged. The Rebuild needed notice,
// Rebuild itself and the checks before Run, browser actions and Build all ask this list; no caller keeps its own flags.

import { timed, type StepDuration } from './step-timing.ts';

/** Who asks: the status notice, an explicit Rebuild, a native Run, a browser action (preview, web build, icon) or Build. */
export type PreparationAction = 'notice' | 'startup' | 'rebuild' | 'run' | 'browser' | 'package';

export interface PreparationRequest<D = unknown> {
  action: PreparationAction;
  /** The action launches or packages native code (the host and selected plugins). */
  native?: boolean;
  /** Rebuild all: prepare every entry it can, even when its inputs look current. Plain Rebuild prepares only what is stale. */
  force?: boolean;
  /** An automatic write: the producer checks its receipt under its lock. 'missing-copy' also needs the copy to be gone; 'automatic' is the background keeper's, which also rebuilds a stale or first copy. */
  recovery?: 'missing-copy' | 'automatic';
  /** What the package being built needs, when a Build has resolved it. */
  delivery?: D;
}

export type PreparationCheck = { ready: true } | { ready: false; reason: string };
export interface PreparationOutcome { restart?: boolean }

export interface Preparation<C, D = unknown> {
  id: string;
  /** Short phrase for the Rebuild needed notice, such as "workspace packages". */
  label: string;
  /**
   * Whether this entry is ready for the request; an entry the action does not use answers ready. `signal` is the
   * asking job's cancel signal (none for the status notice): a long check, such as hashing pinned files, stops on it.
   */
  check(request: PreparationRequest<D>, signal?: AbortSignal): Promise<PreparationCheck>;
  /** Whether the request's own job may prepare it; otherwise the action refuses with the entry's reason. */
  preparedBy(request: PreparationRequest<D>): boolean;
  /** Replaces shared workspace state, so apps and other jobs must be stopped first. */
  exclusive?: boolean;
  /** The job line a Rebuild writes when this entry is current and skipped, such as "Host and plugins are current: skipped." */
  current?: string;
  prepare(request: PreparationRequest<D>, ctx: C): Promise<PreparationOutcome | void>;
}

/** Where `prepare` reports how long each entry took: a job line per entry, and optionally the collected durations. */
export interface PreparationTiming { line(text: string): void; steps?: StepDuration[] }

export interface PendingPreparation<C, D = unknown> { entry: Preparation<C, D>; reason: string }

export class PreparationList<C, D = unknown> {
  readonly entries: readonly Preparation<C, D>[];
  constructor(entries: readonly Preparation<C, D>[]) {
    this.entries = entries;
    const ids = new Set<string>();
    for (const entry of entries) {
      if (ids.has(entry.id)) throw new Error(`duplicate preparation ${entry.id}`);
      ids.add(entry.id);
    }
  }

  /**
   * Every entry not ready for the request, in list order. A check that throws reports its error as the reason, unless
   * the job's `signal` was aborted: then the cancellation propagates, so Cancel ends the job during the checks.
   */
  async pending(request: PreparationRequest<D>, only?: readonly string[], signal?: AbortSignal): Promise<PendingPreparation<C, D>[]> {
    const pending: PendingPreparation<C, D>[] = [];
    for (const entry of this.entries) {
      if (only && !only.includes(entry.id)) continue;
      signal?.throwIfAborted();
      const result = await entry.check(request, signal).catch((error: unknown): PreparationCheck => {
        signal?.throwIfAborted();
        return { ready: false, reason: (error as Error).message || String(error) };
      });
      if (!result.ready) pending.push({ entry, reason: result.reason });
    }
    return pending;
  }

  /** The lines naming each entry a Rebuild skips because it is current: entries with a `current` line that are not pending. */
  skipped(pending: readonly PendingPreparation<C, D>[], only?: readonly string[]): string[] {
    const waiting = new Set(pending.map(item => item.entry.id));
    return this.entries.filter(entry => entry.current && !waiting.has(entry.id) && (!only || only.includes(entry.id))).map(entry => entry.current!);
  }

  /** The first pending entry the request cannot prepare in its own job, or null. */
  refusal(pending: readonly PendingPreparation<C, D>[], request: PreparationRequest<D>): PendingPreparation<C, D> | null {
    return pending.find(item => !item.entry.preparedBy(request)) ?? null;
  }

  /**
   * Prepares the given pending entries in list order; true when one of them needs a panel restart to take effect.
   * With `timing`, each entry's duration is written as `<label>: <seconds> s`, also when it fails or is cancelled.
   */
  async prepare(pending: readonly PendingPreparation<C, D>[], request: PreparationRequest<D>, ctx: C, between?: () => void, timing?: PreparationTiming): Promise<boolean> {
    let restart = false;
    for (const item of pending) {
      if (!item.entry.preparedBy(request)) continue;
      between?.();
      const work = () => item.entry.prepare(request, ctx);
      const outcome = timing ? await timed(text => timing.line(text), item.entry.label, work, timing.steps) : await work();
      if (outcome?.restart) restart = true;
    }
    return restart;
  }
}
