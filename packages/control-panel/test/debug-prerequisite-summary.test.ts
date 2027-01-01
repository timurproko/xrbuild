import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freeBadge, itemBadge, prerequisiteSummary, type SummaryRow } from '../ui/features/debug/prerequisite-summary.ts';
import { questBadge } from '../ui/features/apps/quest-badge.ts';
import type { TestPrerequisite } from '../ui/shared/models/debug-tests.ts';

const item = (fields: Partial<TestPrerequisite>, installing = false): SummaryRow => ({ kind: 'item', item: { id: 'i', label: 'Item', state: 'ready', ...fields }, installing });
const quest = (status: Parameters<typeof questBadge>[0]): SummaryRow => { const { label, tone } = questBadge(status); return { kind: 'quest', badge: { text: label, tone } }; };
const free = (busy: boolean): SummaryRow => ({ kind: 'free', busy });
/** The badge a row shows, read where the row reads it; null for a row that shows a button. */
const rowBadge = (row: SummaryRow) => row.kind === 'item' ? itemBadge(row.item) : row.kind === 'quest' ? row.badge : freeBadge(row.busy);

test('The folded Prerequisites header shows each row state with its row\'s own word and colour, and counts only rows that read ready', () => {
  assert.deepEqual(prerequisiteSummary([]), [], 'no rows with a state: no summary');
  const states: [string, SummaryRow, boolean][] = [
    ['Ready', item({}), true],
    ['missing, Install', item({ state: 'missing', installable: true }), false],
    ['missing, Build', item({ state: 'missing', installable: true, verb: 'build' }), false],
    ['missing, Rebuild', item({ state: 'missing', fix: 'rebuild' }), false],
    ['missing, Update', item({ state: 'missing', fix: 'update' }), false],
    ['missing, Update for an install', item({ state: 'missing', installable: true, update: true }), false],
    ['blocked', item({ state: 'blocked', detail: 'Connect the Quest by USB to install' }), false],
    ['missing, not installable here', item({ state: 'missing' }), false],
    ['installing or building', item({ state: 'missing', installable: true, verb: 'build' }, true), false],
    ['failed', item({ state: 'missing', installable: true, failed: 'Could not build' }), false],
    ['Wi-Fi to the Quest, Set up', item({ id: 'quest-wifi', state: 'missing', installable: true, verb: 'setup' }), false],
    ['Quest Connected', quest({ quest: {} }), true],
    ['Quest Asleep', quest({ quest: { asleep: true } }), false],
    ['Quest Disconnected', quest({ quest: null }), false],
    ['Quest Refreshing', quest(null), false],
    ['Free', free(false), true],
    ['Busy', free(true), false],
  ];
  for (const [name, row, ready] of states) {
    const [count, ...pills] = prerequisiteSummary([item({}), row]), own = rowBadge(row);
    assert.deepEqual(count, { text: `${ready ? 2 : 1} of 2 Ready`, tone: ready ? 'ok' : 'warn' }, `${name}: counted as its row reads`);
    // A pill the folded header shows for this row is its row's badge, word and tone alike.
    for (const pill of pills) assert.deepEqual(pill, own, `${name}: the folded pill matches the row`);
  }
  assert.deepEqual(prerequisiteSummary([item({}), quest({ quest: { asleep: true } })]).at(-1), { text: 'Asleep', tone: 'warn' }, 'Asleep is amber, as its row');
  assert.deepEqual(prerequisiteSummary([item({}), quest({ quest: null })]).at(-1), { text: 'Disconnected', tone: 'neutral' }, 'Disconnected keeps its row\'s colour');
  // Several at once: Busy is the one state named.
  assert.deepEqual(prerequisiteSummary([item({ state: 'missing', installable: true }), quest({ quest: null }), free(true)]), [{ text: '0 of 3 Ready', tone: 'warn' }, { text: 'Busy', tone: 'warn' }]);
  // A Quest not read yet keeps the count honest and shows no loading word.
  assert.deepEqual(prerequisiteSummary([item({}), quest(null)]), [{ text: '1 of 2 Ready', tone: 'warn' }]);
});
