import { PLATFORM_SLOT_MAPPING } from './platform-declarations.js';

export const platformOrderSurface = surface => surface === 'display' ? 'run' : surface;
export const platformSlotFor = (choice, surface, mapping = PLATFORM_SLOT_MAPPING) => Object.entries(mapping)
  .find(([, row]) => row[platformOrderSurface(surface)] === choice)?.[0] ?? null;
const unique = values => [...new Set(values.filter(Boolean))];
/** Authoritative slots, or a read-only migration of Run's old order before the shared legacy fallback. */
export function platformSlotsFor(layout, mapping = PLATFORM_SLOT_MAPPING) {
  if (Array.isArray(layout?.platformSlots)) return unique([...layout.platformSlots, ...Object.keys(mapping)]);
  const legacy = layout?.platformOrders?.run ?? layout?.platformOrder ?? [];
  // Run is authoritative when old arrays also contain another surface's leftover identities.
  const run = legacy.map(choice => platformSlotFor(choice, 'run', mapping));
  const fallback = legacy.map(choice => Object.entries(mapping).find(([, row]) => Object.values(row).includes(choice))?.[0]);
  return unique([...run, ...fallback, ...Object.keys(mapping)]);
}
export const platformOrderFor = (layout, surface, mapping = PLATFORM_SLOT_MAPPING) => platformSlotsFor(layout, mapping)
  .map(slot => mapping[slot]?.[platformOrderSurface(surface)]).filter(Boolean);
/** Unmapped platforms stay after mapped slots, in the declaration's supplied order. */
export function orderedPlatformChoices(options, layout, surface, mapping = PLATFORM_SLOT_MAPPING) {
  const rank = new Map(platformOrderFor(layout, surface, mapping).map((id, index) => [id, index]));
  return options.map((id, index) => ({ id, index })).sort((a, b) => (rank.get(a.id) ?? 1e6 + a.index) - (rank.get(b.id) ?? 1e6 + b.index)).map(item => item.id);
}
/** Reorder visible slots without discarding stored slots whose platforms are currently absent. */
export function platformSlotsAfterDrop(layout, choices, surface, mapping = PLATFORM_SLOT_MAPPING) {
  const visible = unique(choices.map(choice => platformSlotFor(choice, surface, mapping))), shown = new Set(visible);
  const remaining = [...visible], result = platformSlotsFor(layout, mapping).map(slot => shown.has(slot) ? remaining.shift() : slot);
  return unique([...result, ...remaining]);
}
