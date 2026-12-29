import { PLATFORM_SLOT_MAPPING } from './platform-declarations.ts';

/** Slot table: slot id -> the platform choice it shows on each surface (run, build, publish). */
export type PlatformSlotMapping = Readonly<Record<string, Readonly<Record<string, string>>>>;
export interface PlatformSlotLayout { platformSlots?: readonly string[]; platformOrders?: Readonly<Record<string, readonly string[]>>; platformOrder?: readonly string[] }

export const platformOrderSurface = (surface: string): string => surface === 'display' ? 'run' : surface;
export const platformSlotFor = (choice: string, surface: string, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string | null => Object.entries(mapping)
  .find(([, row]) => row[platformOrderSurface(surface)] === choice)?.[0] ?? null;
const unique = <T>(values: ReadonlyArray<T | null | undefined | false | ''>): T[] => [...new Set(values.filter(Boolean) as T[])];
/** Authoritative slots, or a read-only migration of Run's old order before the shared legacy fallback. */
export function platformSlotsFor(layout: PlatformSlotLayout | null | undefined, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string[] {
  if (Array.isArray(layout?.platformSlots)) return unique([...layout.platformSlots, ...Object.keys(mapping)]);
  const legacy = layout?.platformOrders?.run ?? layout?.platformOrder ?? [];
  // Run is authoritative when old arrays also contain another surface's leftover identities.
  const run = legacy.map(choice => platformSlotFor(choice, 'run', mapping));
  const fallback = legacy.map(choice => Object.entries(mapping).find(([, row]) => Object.values(row).includes(choice))?.[0]);
  return unique([...run, ...fallback, ...Object.keys(mapping)]);
}
export const platformOrderFor = (layout: PlatformSlotLayout | null | undefined, surface: string, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string[] => platformSlotsFor(layout, mapping)
  .map(slot => mapping[slot]?.[platformOrderSurface(surface)]).filter(Boolean) as string[];
/** Unmapped platforms stay after mapped slots, in the declaration's supplied order. */
export function orderedPlatformChoices(options: readonly string[], layout: PlatformSlotLayout | null | undefined, surface: string, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string[] {
  const rank = new Map(platformOrderFor(layout, surface, mapping).map((id, index) => [id, index]));
  return options.map((id, index) => ({ id, index })).sort((a, b) => (rank.get(a.id) ?? 1e6 + a.index) - (rank.get(b.id) ?? 1e6 + b.index)).map(item => item.id);
}
/** Reorder visible slots without discarding stored slots whose platforms are currently absent. */
export function platformSlotsAfterDrop(layout: PlatformSlotLayout | null | undefined, choices: readonly string[], surface: string, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string[] {
  const visible = unique(choices.map(choice => platformSlotFor(choice, surface, mapping))), shown = new Set(visible);
  const remaining = [...visible], result = platformSlotsFor(layout, mapping).map(slot => shown.has(slot) ? remaining.shift() : slot);
  return unique([...result, ...remaining]);
}
