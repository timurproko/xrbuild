import { PLATFORM_SLOT_MAPPING } from './platform-declarations.ts';

/** Slot table: slot id -> the platform choice it shows on each surface (run, build, publish). */
export type PlatformSlotMapping = Readonly<Record<string, Readonly<Record<string, string>>>>;
export type PlatformTabSurface = 'run' | 'build';
export type PlatformTabOrders = Readonly<Partial<Record<PlatformTabSurface, readonly string[]>>>;
export interface PlatformSlotLayout {
  platformSlots?: readonly string[];
  platformOrders?: Readonly<Record<string, readonly string[]>>;
  platformOrder?: readonly string[];
  platformTabOrders?: PlatformTabOrders;
}

export const isPlatformTabSurface = (surface: unknown): surface is PlatformTabSurface => surface === 'run' || surface === 'build';
export const platformOrderSurface = (surface: string): string => surface === 'display' ? 'run' : surface;
export const platformSlotFor = (choice: string, surface: string, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string | null => Object.entries(mapping)
  .find(([, row]) => row[platformOrderSurface(surface)] === choice)?.[0] ?? null;
const unique = <T>(values: ReadonlyArray<T | null | undefined | false | ''>): T[] => [...new Set(values.filter(Boolean) as T[])];
/** Match the old shared presentation until a surface has an explicit order. */
export function platformSlotsFor(layout: PlatformSlotLayout | null | undefined, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string[] {
  if (Array.isArray(layout?.platformSlots)) return unique([...layout.platformSlots, ...Object.keys(mapping)]);
  const legacy = layout?.platformOrders?.run ?? layout?.platformOrder ?? [];
  // Run is authoritative when old arrays also contain another surface's leftover identities.
  const run = legacy.map(choice => platformSlotFor(choice, 'run', mapping));
  const fallback = legacy.map(choice => Object.entries(mapping).find(([, row]) => Object.values(row).includes(choice))?.[0]);
  return unique([...run, ...fallback, ...Object.keys(mapping)]);
}
export function platformOrderFor(layout: PlatformSlotLayout | null | undefined, surface: string, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): readonly string[] {
  const key = platformOrderSurface(surface);
  const saved = isPlatformTabSurface(key) ? layout?.platformTabOrders?.[key] : undefined;
  return saved ?? unique(platformSlotsFor(layout, mapping).map(slot => mapping[slot]?.[key]));
}
export function orderedPlatformChoices(options: readonly string[], layout: PlatformSlotLayout | null | undefined, surface: string, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string[] {
  const rank = new Map(platformOrderFor(layout, surface, mapping).map((id, index) => [id, index]));
  return options.map((id, index) => ({ id, index })).sort((a, b) => (rank.get(a.id) ?? 1e6 + a.index) - (rank.get(b.id) ?? 1e6 + b.index)).map(item => item.id);
}
/** Keep saved positions of choices absent from this render, such as a temporarily unavailable plugin. */
export function platformOrderAfterDrop(layout: PlatformSlotLayout | null | undefined, choices: readonly string[], surface: PlatformTabSurface, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string[] {
  const visible = unique(choices), shown = new Set(visible);
  const remaining = [...visible];
  const result = platformOrderFor(layout, surface, mapping).map(choice => shown.has(choice) ? remaining.shift()! : choice);
  return [...result, ...remaining];
}
