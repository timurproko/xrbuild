import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { APPEARANCE, LIVE_STEPS, VOICE_STEPS } from '@xr-build/pc-checks/engine';
import { REPO } from '../src/env.ts';
import { testDialogMessage } from '../ui/features/debug/test-message.ts';

test('Debug Tests shows a short recovery for a package conflict and an unknown error', () => {
  assert.equal(testDialogMessage('POST /api/projects/example/package answered 409: The workspace packages no longer match its lockfile, so plugin packagers may not load. Press Rebuild to install them.', true, false), 'Choose Rebuild');
  assert.equal(testDialogMessage('An unexpected failure with private diagnostic details', true, false), 'See the log for details');
});

// The captain met "Choose what you see" above Yes, No and Did not look, and above Reference seen and Reference unavailable:
// the dialog had swapped each question longer than 64 characters, or of two sentences, for that generic line. A question is
// always shown, and every Debug test's question must be short enough for the dialog, in its own words or its short copy.
const CHECKS = path.join(REPO, 'tools/pc-checks');
const LITERAL = String.raw`'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|` + '`(?:[^`\\\\]|\\\\.)*`';
// A template's values are lane, side and setting names, such as Wi-Fi or Right.
const unquote = (literal: string) => literal.slice(1, -1).replace(/\$\{[^}]*\}/g, 'Right').replace(/\\(.)/g, '$1');
// The questions asked through a name rather than a literal, and the table or constant each comes from.
const NAMED = new Set(['question', 'APPEARANCE.skeleton', 'APPEARANCE.metaHands', 'APPEARANCE.wrist', 'APPEARANCE.fingers', 'APPEARANCE.touch']);

test('every Debug test question reaches the dialog in short words of its own, never a generic line', async () => {
  const asked: { where: string; question: string; display?: string }[] = [];
  for (const file of fs.readdirSync(CHECKS).filter(name => name.endsWith('.mjs') && !name.endsWith('.test.mjs'))) {
    for (const line of fs.readFileSync(path.join(CHECKS, file), 'utf8').split('\n')) {
      for (const call of line.matchAll(/\b(?:ask|asked|answer)\(\s*([^,)\s]*)(.*)/g)) {
        const literal = new RegExp(`^(${LITERAL})(.*)`).exec(call[1] + call[2]);
        if (!literal) { assert.ok(NAMED.has(call[1].replace(/\(.*/, '')) || /^(?:text|question)$/.test(call[1]), `${file}: ask(${call[1]}) names a question this test does not read`); continue; }
        const display = new RegExp(`\\{\\s*question:\\s*(${LITERAL})`).exec(literal[2]);
        asked.push({ where: file, question: unquote(literal[1]), display: display ? unquote(display[1]) : undefined });
      }
    }
  }
  for (const row of [...Object.values(LIVE_STEPS).flat() as { question: string; display?: { question: string } }[], ...VOICE_STEPS])
    asked.push({ where: row.question, question: row.question, display: row.display?.question });
  for (const question of [APPEARANCE.metaHands, APPEARANCE.wrist, APPEARANCE.fingers, APPEARANCE.skeleton, APPEARANCE.touch('right')])
    asked.push({ where: 'observations.mjs', question });
  assert.ok(asked.length > 60, `found ${asked.length} questions`);
  for (const { where, question, display } of asked) {
    const shown = display ?? testDialogMessage(question, false, true);
    assert.ok(shown.length <= 64, `${where}: "${question}" shows as "${shown}", ${shown.length} characters`);
    assert.ok(shown !== 'Running' && shown !== 'Choose what you see', `${where}: "${question}" shows as "${shown}"`);
  }
  assert.equal(testDialogMessage('A question no copy names, with two parts. Is it shown?', false, true), 'A question no copy names, with two parts. Is it shown?');
});

test('unknown headset preparation failures name the step and first sentence without paths', () => {
  assert.equal(testDialogMessage('Headset package did not finish: Project settings changed during Build. Review them and try again.', true, false, 1), 'Package build failed: Project settings changed during Build. See log');
  assert.equal(testDialogMessage('Headset package did not finish: Tool failed at C:/Users/Example/secret. Retry.', true, false, 1), 'Package build failed: Tool failed at [path]. See log');
  assert.equal(testDialogMessage('POST /api/projects/sample/package answered 502: Packaging operation ended without a result. Retry.', true, false, 1), 'Package build failed: Packaging operation ended without a result. See log');
  assert.equal(testDialogMessage('', true, false, 1), 'Could not build the headset package');
});
