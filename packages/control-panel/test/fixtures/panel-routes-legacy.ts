/**
 * Inventory rows the approved split assigns to a feature whose handlers stay outside that feature's route table: server.ts
 * and the Panel still serve them until their own step moves them. Each key is `METHOD path`.
 */
export const LEGACY_OUTSIDE_TABLE: ReadonlySet<string> = new Set([
  'GET events', 'GET ping', 'GET preparing', 'POST app-ai', 'POST app-hands', 'POST app-rendering', 'POST quit', 'POST restart',
]);
