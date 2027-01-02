import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { APPEARANCE, LIVE_STEPS, VOICE_STEPS } from '@xr-build/pc-checks/engine';
import { REPO } from '../src/env.ts';
import { asksToAct, testDialogMessage, testProblem } from '../ui/features/debug/test-message.ts';

test('Debug Tests says what broke in one short line and what to do about it apart, for a package conflict and an unknown error', () => {
  const conflict = 'POST /api/projects/example/package answered 409: The workspace packages no longer match its lockfile, so plugin packagers may not load. Press Rebuild to install them.';
  assert.equal(testDialogMessage(conflict, true, false), 'The workspace packages are out of date');
  assert.equal(testProblem(conflict).fix, 'Choose Rebuild, then start again.');
  assert.deepEqual(testProblem('An unexpected failure with private diagnostic details'), { what: 'The test could not continue', fix: 'See the log for details.' });
});

test('every engine state that once showed "Test in progress" or "Running" now has its own status', () => {
  const says = (text: string) => testDialogMessage(text, false, false);
  assert.equal(says('Put on the headset for the package checks.'), 'Put on the headset');
  assert.equal(says('Leave the headset off. Checking the embedded server after 10 minutes.'), 'Leave the headset off for 10 minutes');
  assert.equal(says('Cable · XR Build Dev · Dev server: starting. Leave the headset off until asked.'), 'Leave the headset off until asked');
  assert.equal(says('Cable · XR Build Dev: holding MR for 8 s.'), 'Holding MR for 8 s');
  assert.equal(says('Waiting for hand tracking: Building TensorRT engines (1 of 2), 40 s'), 'Waiting for hand tracking to start');
  assert.equal(says('No hand seen yet. Hold one hand in front of the cameras and keep it moving.'), 'No hand seen yet');
  assert.equal(says('Open app on desktop.'), 'Opening the app');
  assert.equal(says('Each connected monitor in turn on desktop. Moving the app to monitor 2 of 3.'), 'Moving the app to monitor 2 of 3');
  assert.equal(says('Stopped.'), 'Stopped');
  assert.equal(says('results'), 'Saving the result', 'the engine finalizes its log even when the run failed');
  assert.equal(says('Open app'), 'Opening the app');
  assert.equal(says('Display: 3D'), 'Display: 3D');
  assert.equal(says('Video hevc 3D'), 'Checking HEVC video in 3D');
  assert.equal(says('Video resize: no display change observed.'), 'Some video readings are missing');
  assert.equal(says('Video h264 3D: eye identity not proven.'), 'Recorded eye not verified');
  assert.equal(says('Cable VR: Photo readback missing.'), 'Photo readback missing');
  assert.equal(says('The time limit left readings incomplete.'), 'Time limit reached');
  assert.equal(says('Cleanup could not be confirmed.'), 'Cleanup not confirmed');
});

test('a failure names what broke for the status line, and a browser view not seen no longer says to put on the headset', () => {
  assert.equal(testDialogMessage('First launch: the app did not draw on the Quest within 90 s.', true, false), 'The app did not draw on the headset');
  assert.equal(testDialogMessage('Browser: the view was not confirmed.', true, false), 'The browser view was not confirmed');
  assert.equal(testProblem('Browser: the view was not confirmed.').fix, 'Check the app in the browser window.');
  assert.equal(testProblem('No Quest answers over Wi-Fi').what, 'The Quest is not answering over Wi-Fi');
  assert.equal(testProblem('Video av1 3D: eye identity failed (right eye).').what, 'The clip shows the right eye');
  assert.equal(testProblem('Video app end: more than one new clip.').what, 'The video check failed');
  assert.equal(testDialogMessage('Hand tracking did not start within 6 minutes. Its last status: off', true, false), 'No hand tracking yet');
  assert.equal(testDialogMessage('App launch on desktop failed: Stop while launching: the app started after Stop.', true, false), 'The app started after Stop');
});

test('a status asks the person to act only when it says what to do or asks a question', () => {
  for (const act of ['Put on the headset', 'Take off the headset and wait for a dark screen', 'Keep one hand moving in view', 'Can you see the room and your hands?']) assert.ok(asksToAct(act), act);
  for (const wait of ['Opening the app', 'Reading the results', 'Leave the headset off for 10 minutes', 'Running']) assert.ok(!asksToAct(wait), wait);
});

// The captain met "Choose what you see" above Yes, No and Did not look, and above Reference seen and Reference unavailable:
// the dialog had swapped each question longer than 64 characters, or of two sentences, for that generic line. A question is
// always shown, and every Debug test's question must be short enough for the dialog, in its own words or its short copy.
const CHECKS = path.join(REPO, 'tools/pc-checks');
const LITERAL = String.raw`'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|` + '`(?:[^`\\\\]|\\\\.)*`';
// A template's values are lane, side and setting names, such as Wi-Fi or Right.
const unquote = (literal: string) => literal.slice(1, -1).replace(/\$\{[^}]*\}/g, 'Right').replace(/\\(.)/g, '$1');
// The questions asked through a name rather than a literal, and the table or constant each comes from.
const NAMED = new Set(['question', 'BROWSER_VISIBLE', 'APPEARANCE.skeleton', 'APPEARANCE.metaHands', 'APPEARANCE.wrist', 'APPEARANCE.fingers', 'APPEARANCE.touch']);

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
  assert.ok(asked.length > 50, `found ${asked.length} questions`);
  const problems: string[] = [];
  for (const { where, question, display } of asked) {
    const shown = display ?? testDialogMessage(question, false, true);
    if (shown.length > 64 || shown === 'Running' || shown === 'Choose what you see') {
      problems.push(`${where}: "${question}" shows as "${shown}", ${shown.length} characters`);
    }
  }
  assert.ok(problems.length === 0, ['Questions must use their own words and at most 64 characters:', ...problems].join('\n'));
  assert.equal(testDialogMessage('A question no copy names, with two parts. Is it shown?', false, true), 'A question no copy names, with two parts. Is it shown?');
});

test('the test window names no preparation step: a build runs under Prerequisites, so an unknown failure says to see the log', () => {
  assert.equal(testProblem('Headset package did not finish: Project settings changed during Build. Review them and try again.').fix, 'See the log for details.');
  assert.equal(testProblem('POST /api/projects/sample/package answered 502: Packaging operation ended without a result. Retry.').fix, 'See the log for details.');
  assert.equal(testDialogMessage('Starting the test.', false, false), 'Starting the test');
});
