import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { assertWiringSummary, runWiringFiles, wiringEnvironment } from './run-wiring.mjs';

test('wiring selects exactly the three platform files and the declaration extension', () => {
  assert.deepEqual(runWiringFiles, ['desktop-run-presets-browser.test.ts', 'browser-run-presets-browser.test.ts', 'headset-run-presets-browser.test.ts', 'run-declaration-extension-browser.test.ts']);
});
test('wiring refuses missing browsers and scratch inside product sources before launching', () => {
  assert.throws(() => wiringEnvironment({}), /requires XRB_TEST_BROWSER/);
  assert.throws(() => wiringEnvironment({ XRB_TEST_BROWSER: 'missing.exe' }), /requires XRB_TEST_BROWSER/);
  assert.throws(() => wiringEnvironment({ XRB_TEST_BROWSER: process.execPath }), /requires an absolute external XRB_TEST_ROOT/);
  assert.throws(() => wiringEnvironment({ XRB_TEST_BROWSER: process.execPath, XRB_TEST_ROOT: path.resolve(import.meta.dirname, '..') }), /outside product sources/);
});
test('a successful exit with skips or no tests is not browser acceptance', () => {
  assert.doesNotThrow(() => assertWiringSummary('# tests 4\r\n# pass 4\r\n# fail 0\r\n# skipped 0\r\n'));
  for (const summary of ['', '# tests 4\n# pass 0\n# fail 0\n# skipped 4\n', '# tests 5\n# pass 5\n# fail 0\n# skipped 0\n']) assert.throws(() => assertWiringSummary(summary), /exactly four passing tests and zero skips/);
});
