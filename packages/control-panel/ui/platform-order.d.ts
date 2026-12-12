/** Slot table: slot id -> the platform choice it shows on each surface (run, build, publish). */
export type PlatformSlotMapping = Readonly<Record<string, Readonly<Record<string, string>>>>;
export interface PlatformSlotLayout { platformSlots?: readonly string[]; platformOrders?: Readonly<Record<string, readonly string[]>>; platformOrder?: readonly string[] }
export function platformOrderSurface(surface: string): string;
export function platformSlotFor(choice: string, surface: string, mapping?: PlatformSlotMapping): string | null;
export function platformSlotsFor(layout: PlatformSlotLayout | null | undefined, mapping?: PlatformSlotMapping): string[];
export function platformOrderFor(layout: PlatformSlotLayout | null | undefined, surface: string, mapping?: PlatformSlotMapping): string[];
export function orderedPlatformChoices(options: readonly string[], layout: PlatformSlotLayout | null | undefined, surface: string, mapping?: PlatformSlotMapping): string[];
export function platformSlotsAfterDrop(layout: PlatformSlotLayout | null | undefined, choices: readonly string[], surface: string, mapping?: PlatformSlotMapping): string[];
