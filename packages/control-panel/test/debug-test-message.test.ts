import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { testDialogMessage } from '../ui/features/debug/test-message.ts';

test('Debug Tests shows a short recovery for a package conflict and an unknown error', () => {
  assert.equal(testDialogMessage('POST /api/projects/example/package answered 409: The workspace packages no longer match its lockfile, so plugin packagers may not load. Press Rebuild to install them.', true, false), 'Choose Rebuild');
  assert.equal(testDialogMessage('An unexpected failure with private diagnostic details', true, false), 'See the log for details');
});
