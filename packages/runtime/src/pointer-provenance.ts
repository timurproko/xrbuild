/** Internal provenance avoids treating SDK-emulated hand events as a second physical mouse. */
export interface PointerProvenance { handId: number | null; captured: boolean; cancelled: boolean }
const provenance = new WeakMap<Event, PointerProvenance>();
export function pointerProvenance(event: Event): PointerProvenance | undefined { return provenance.get(event); }
/** Marks an event the SDK emulated from a hand; only PointerEmulation calls this. */
export function markPointerProvenance(event: Event, value: PointerProvenance): void { provenance.set(event, value); }
