/**
 * Inventory rows the approved split assigns to the run feature whose handlers stay outside the run route table: server.ts
 * and the Panel still serve them until their own step moves them. Each key is `METHOD path`.
 */
export const LEGACY_OUTSIDE_RUN_TABLE: ReadonlySet<string> = new Set([
  'GET activity', 'POST activity', 'POST activity/clear', 'GET events', 'POST app-ai', 'POST app-rendering',
]);
