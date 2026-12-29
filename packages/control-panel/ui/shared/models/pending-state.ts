// The request-and-confirm rule of every plugin and layer switch, with no DOM: a click requests a side, only one request
// is in flight, the requested side stays shown until the confirmed state reaches it, and a failed request returns to the
// last confirmed side. The Plugins page's switches (features/plugins/pending-switch.js) and the Hands layer switch
// (features/hands/hands-postprocessing.js) each add their own drawing and lock on top of it.

export interface PendingState {
  readonly pending: boolean | null;
  readonly confirmed: boolean;
  readonly value: boolean;
  request(next: boolean): boolean;
  fail(): void;
  sync(value: unknown): { value: boolean; locked: boolean; settled: boolean };
}

/** @param initial the side the switch starts confirmed on */
export function pendingState(initial = false): PendingState {
  let pending: boolean | null = null, confirmed = !!initial;
  return {
    /** The requested side while a change is in flight, else null. */
    get pending() { return pending; },
    /** The last confirmed side. */
    get confirmed() { return confirmed; },
    /** The side to present: the request while pending, else the last confirmed state. */
    get value() { return pending ?? confirmed; },
    /** Starts a request; false while another is in flight, which stays the one shown. */
    request(next: boolean) { if (pending !== null) return false; pending = next; return true; },
    /** The request failed: back to the confirmed side. */
    fail() { pending = null; },
    /**
     * Takes the confirmed state. While a request is ahead of it the request stays shown and locked; once the confirmed
     * state reaches it the request is settled.
     */
    sync(value: unknown) {
      confirmed = !!value;
      if (pending !== null && confirmed !== pending) return { value: pending, locked: true, settled: false };
      const settled = pending !== null;
      pending = null;
      return { value: confirmed, locked: false, settled };
    },
  };
}
