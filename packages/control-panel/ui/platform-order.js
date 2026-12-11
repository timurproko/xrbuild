// Layout presentation only; a missing surface retains its legacy order without a read-time migration.
export const PLATFORM_ORDER_SURFACES = Object.freeze(['run', 'build', 'publish']);
export const platformOrderSurface = surface => surface === 'display' ? 'run' : surface;
export const platformOrderFor = (layout, surface) => layout?.platformOrders?.[platformOrderSurface(surface)] ?? layout?.platformOrder ?? [];
