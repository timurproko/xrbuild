// Intent: a test split so each part fits five minutes is listed beside the test it came from, not at the end of its group.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog } from '@xr-build/pc-checks/engine';
import { inCaseOrder } from '../ui/features/debug/case-order.ts';

test('the Cases list shows a split test right after the test it came from, in number order otherwise', () => {
  const tests = catalog(), headset = tests.filter(check => check.platforms.length === 1 && check.platforms[0] === 'headset');
  const rows = inCaseOrder(headset, tests), order = rows.map(check => check.id);
  assert.equal(order[0], 'inputs');
  assert.equal(order.indexOf('connection-wifi'), order.indexOf('connection') + 1);
  assert.equal(order.indexOf('pointer-models'), order.indexOf('pointer-input') + 1);
  rows.forEach((check, at) => { if (check.family && check.id !== check.family) assert.equal(rows[at - 1].family, check.family, `${check.id} follows its family`); });
  assert.deepEqual(order.slice(1, 3), ['headset', 'render']);
});
