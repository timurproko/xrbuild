/** Internal provenance avoids treating SDK-emulated hand events as a second physical mouse. */
export interface PointerProvenance { handId: number | null; captured: boolean; cancelled: boolean }
const provenance = new WeakMap<Event, PointerProvenance>();
export function pointerProvenance(event: Event): PointerProvenance | undefined { return provenance.get(event); }
/** Marks an event the SDK emulated from a hand; only PointerEmulation calls this. */
export function markPointerProvenance(event: Event, value: PointerProvenance): void { provenance.set(event, value); }

// Native-only DOM controls must not intercept the SDK's hand hit-test, even while visible to the mouse.
const nativePointerTargets = new WeakSet<object>();
export function markNativePointerTarget(target: object): void { nativePointerTargets.add(target); }
export function isNativePointerTarget(target: object | null | undefined): boolean { return !!target && nativePointerTargets.has(target); }
