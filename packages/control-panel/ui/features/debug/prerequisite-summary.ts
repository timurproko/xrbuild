import type { TestPrerequisite } from '../../shared/models/debug-tests.ts';

export type SummaryPill = { text: string; tone: 'ok' | 'warn' | 'neutral' };

/**
 * A Prerequisites row, each with a state: an item the panel lists, the Quest's connection, or whether the panel is free.
 * Prerequisites has no row without a state (test-needs.ts). The Quest row carries
 * its badge as the row shows it (questBadge in apps/headset-status.tsx), so the folded header cannot word or colour it
 * differently.
 */
export type SummaryRow =
  | { kind: 'item'; item: TestPrerequisite; installing?: boolean }
  | { kind: 'quest'; badge: SummaryPill }
  | { kind: 'free'; busy: boolean };

/** An item row's badge, or null where the row shows its button (Install, Build, Rebuild, Update and the like) instead. */
export function itemBadge(item: TestPrerequisite): SummaryPill | null {
  if (item.state === 'ready') return { text: 'Ready', tone: 'ok' };
  if (item.state === 'missing' && item.fix) return null;
  if (item.state === 'blocked' || !item.installable) return { text: 'Not ready', tone: 'warn' };
  return null;
}
/** Whether the panel is free for a test, as its row's badge says it. */
export const freeBadge = (busy: boolean): SummaryPill => busy ? { text: 'Busy', tone: 'warn' } : { text: 'Free', tone: 'ok' };

/**
 * What the folded Prerequisites header shows: "X of Y Ready", counting only the rows that read ready (Ready, Connected or
 * Free), green when all of them do, then at most one state the person acts on that is not an install, with its row's own
 * word and colour: Busy first, then the Quest's state. Asleep is counted as not ready although Play wakes the Quest, so the
 * count says what the rows say. A Quest still Refreshing counts as not ready and has no pill.
 */
export function prerequisiteSummary(rows: readonly SummaryRow[]): SummaryPill[] {
  if (!rows.length) return [];
  const ready = (row: SummaryRow) => row.kind === 'item' ? itemBadge(row.item)?.text === 'Ready' && !row.installing
    : row.kind === 'quest' ? row.badge.text === 'Connected' : freeBadge(row.busy).text === 'Free';
  const count = rows.filter(ready).length, pills: SummaryPill[] = [{ text: `${count} of ${rows.length} Ready`, tone: count === rows.length ? 'ok' : 'warn' }];
  const quest = rows.find(row => row.kind === 'quest'), busy = rows.find(row => row.kind === 'free' && row.busy);
  if (busy?.kind === 'free') pills.push(freeBadge(true));
  else if (quest?.kind === 'quest' && !['Refreshing', 'Connected'].includes(quest.badge.text)) pills.push(quest.badge);
  return pills;
}
