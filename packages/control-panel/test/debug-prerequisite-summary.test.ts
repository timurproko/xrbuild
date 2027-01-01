import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prerequisiteSummary, type SummaryRow } from '../ui/features/debug/prerequisite-summary.ts';

const item = (state: 'ready' | 'missing' | 'blocked', installing = false): SummaryRow => ({ kind: 'item', item: { id: `i-${state}`, label: 'Item', state }, installing });
const quest = (label: string, blocks = false): SummaryRow => ({ kind: 'quest', label, blocks });
const free = (busy: boolean): SummaryRow => ({ kind: 'free', busy });

test('The folded Prerequisites header counts the rows with a state and names one state the person acts on', () => {
  assert.deepEqual(prerequisiteSummary([]), [], 'no rows with a state: no summary');
  assert.deepEqual(prerequisiteSummary([item('ready'), quest('Connected'), free(false)]), [{ text: '3 of 3 Ready', tone: 'ok' }]);
  assert.deepEqual(prerequisiteSummary([item('missing'), item('ready'), quest('Connected'), free(false)]), [{ text: '3 of 4 Ready', tone: 'warn' }]);
  assert.deepEqual(prerequisiteSummary([item('missing', true), item('ready')]), [{ text: '1 of 2 Ready', tone: 'warn' }], 'an installing item is not ready yet');
  // Play wakes an asleep Quest, so Asleep counts as ready and its pill does not read as a blocker.
  assert.deepEqual(prerequisiteSummary([item('ready'), quest('Asleep'), free(false)]), [{ text: '3 of 3 Ready', tone: 'ok' }, { text: 'Asleep', tone: 'neutral' }]);
  assert.deepEqual(prerequisiteSummary([item('ready'), quest('Disconnected', true), free(false)]), [{ text: '2 of 3 Ready', tone: 'warn' }, { text: 'Disconnected', tone: 'warn' }]);
  // Several at once: Busy blocks first and is the one state named.
  assert.deepEqual(prerequisiteSummary([item('missing'), item('blocked'), quest('Disconnected', true), free(true)]), [{ text: '0 of 4 Ready', tone: 'warn' }, { text: 'Busy', tone: 'warn' }]);
  // A Quest not read yet keeps the count honest and shows no loading word.
  assert.deepEqual(prerequisiteSummary([item('ready'), quest('Refreshing')]), [{ text: '1 of 2 Ready', tone: 'warn' }]);
});
