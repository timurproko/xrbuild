import type { TestPrerequisite } from '../../shared/models/debug-tests.ts';
import type { Tone } from '../../design-system/components/types.ts';
import { PREREQUISITE_STATUS } from '../../design-system/status-words.ts';

/** A pill as a row or the folded header shows it; `tooltip` says why a row is not ready where the word alone does not. */
export type SummaryPill = { text: string; tone: Tone; tooltip?: string };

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

/** What a row whose job runs says meanwhile, by what its button does. */
export const VERB_NOTE = { build: 'Building', prepare: 'Preparing', install: 'Installing', verify: 'Checking', setup: 'Setting up' } as const;
const standard = (state: keyof typeof PREREQUISITE_STATUS, tooltip?: string): SummaryPill =>
  ({ text: PREREQUISITE_STATUS[state].word, tone: PREREQUISITE_STATUS[state].tone, ...tooltip ? { tooltip } : {} });

/**
 * What a row that has no button of its own waits for, which shows under its name (Choose an app under Run first, Connect
 * the Quest over USB to check); null for a row its own button makes ready, or one that is ready or failed.
 */
export function itemNote(item: TestPrerequisite): string | null {
  if (item.state === 'ready' || item.failed) return null;
  return item.state === 'blocked' || (!item.installable && !item.fix) ? item.detail ?? null : null;
}

/**
 * An item row's state pill, which every row shows at its right edge, after its button when it has one: Ready; its job's
 * word while it runs (Installing, Preparing, Building); Failed, whose reason shows under the row; or Not ready. A row that
 * waits for its own button says why on hover (Not prepared, Needs update); one that waits for something else says what
 * under its name (itemNote).
 */
export function itemStatus(item: TestPrerequisite, installing = false): SummaryPill {
  if (installing) return { text: item.verb ? VERB_NOTE[item.verb] : item.update ? 'Updating' : 'Installing', tone: PREREQUISITE_STATUS.working.tone };
  if (item.state === 'ready') return standard('ready');
  if (item.failed) return standard('failed');
  return standard('not-ready', itemNote(item) ? undefined : item.detail);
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
  const ready = (row: SummaryRow) => row.kind === 'item' ? itemStatus(row.item, row.installing).text === 'Ready'
    : row.kind === 'quest' ? row.badge.text === 'Connected' : freeBadge(row.busy).text === 'Free';
  const count = rows.filter(ready).length, pills: SummaryPill[] = [{ text: `${count} of ${rows.length} Ready`, tone: count === rows.length ? 'ok' : 'warn' }];
  const quest = rows.find(row => row.kind === 'quest'), busy = rows.find(row => row.kind === 'free' && row.busy);
  if (busy?.kind === 'free') pills.push(freeBadge(true));
  else if (quest?.kind === 'quest' && !['Refreshing', 'Connected'].includes(quest.badge.text)) pills.push(quest.badge);
  return pills;
}
