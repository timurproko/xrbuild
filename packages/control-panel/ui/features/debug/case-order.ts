import type { CheckItem } from '../../shared/models/debug-tests.ts';

/**
 * The Cases list's order within a group: Headset Hands and Controllers first, then by number, with a split test beside the
 * test it came from, which keeps the family's number (tools/pc-checks/splits.mjs).
 */
export function inCaseOrder(rows: CheckItem[], catalog: CheckItem[]) {
  const place = (c: CheckItem) => catalog.find(f => f.id === c.family)?.number ?? c.number;
  return rows.toSorted((a, b) => a.id === 'inputs' ? -1 : b.id === 'inputs' ? 1 : place(a) - place(b) || a.number - b.number);
}
