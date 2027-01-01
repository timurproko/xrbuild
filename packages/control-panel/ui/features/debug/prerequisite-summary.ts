import type { TestPrerequisite } from '../../shared/models/debug-tests.ts';

/**
 * A Prerequisites row that has a state: an item the panel lists, the Quest's connection, or whether the panel is free.
 * A row with no state, such as Wear the headset during the test, is a note and has no summary row.
 */
export type SummaryRow =
  | { kind: 'item'; item: TestPrerequisite; installing?: boolean }
  /** `label` as the Quest row words it; `blocks` when Play cannot start on it now. */
  | { kind: 'quest'; label: string; blocks: boolean }
  | { kind: 'free'; busy: boolean };

export type SummaryPill = { text: string; tone: 'ok' | 'warn' | 'neutral' };

/**
 * What the folded Prerequisites header shows: "X of Y Ready", green when every row with a state lets Play start and amber
 * when one does not, then at most one state the person acts on that is not an install, worded as its row. Busy blocks
 * first, then a Quest Play cannot start on (Disconnected); an Asleep Quest does not hold Play, which wakes it, so it counts
 * as ready and its pill is neutral. A Quest not read yet counts as not ready and has no pill.
 */
export function prerequisiteSummary(rows: readonly SummaryRow[]): SummaryPill[] {
  if (!rows.length) return [];
  const ready = (row: SummaryRow) => row.kind === 'item' ? row.item.state === 'ready' && !row.installing
    : row.kind === 'quest' ? row.label !== 'Refreshing' && !row.blocks : !row.busy;
  const count = rows.filter(ready).length, pills: SummaryPill[] = [{ text: `${count} of ${rows.length} Ready`, tone: count === rows.length ? 'ok' : 'warn' }];
  const quest = rows.find(row => row.kind === 'quest');
  if (rows.some(row => row.kind === 'free' && row.busy)) pills.push({ text: 'Busy', tone: 'warn' });
  else if (quest && !['Refreshing', 'Connected'].includes(quest.label)) pills.push({ text: quest.label, tone: quest.blocks ? 'warn' : 'neutral' });
  return pills;
}
