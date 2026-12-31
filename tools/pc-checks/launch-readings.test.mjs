// The ask behind these tests: the App launch test reports, in plain lines, the readings a person's screenshot needs to
// diagnose a failed launch on Browser or Desktop (task "Debug > Tests > App launch records launch readings by itself").
// The raw answers below were read from a Windows PC by launch-probe.ps1, list-monitors.ps1 and the panel.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chosenMonitor, elevationLine, launchLines, leftoverLine, monitorLine, resultLine, stepLine } from './launch-readings.mjs';

const LIMITED = { admin: false, elevationType: 'limited' };
const ELEVATED = { admin: true, elevationType: 'full' };
// list-monitors.ps1 on a PC with one screen, and the same shape for a second screen.
const ONE = [{ index: 0, device: '\\\\.\\DISPLAY5', name: 'SAMSUNG', primary: true, width: 1920, height: 1080 }];
const TWO = [...ONE, { index: 1, device: '\\\\.\\DISPLAY2', name: 'Display 2', primary: false, width: 2560, height: 1440 }];
const OPTIONS = [{ handle: null, index: 0, name: 'SAMSUNG', primary: true, slots: [] }, { handle: 'monitor-a', index: 1, name: 'Display 2', primary: false, slots: ['slot:monitor-2'] }];
// What the panel answered for a Chrome that exited at once on a chosen monitor (preview-browser.ts), and its host-style last lines.
const REFUSAL = 'Selected monitor: the browser exited before its window appeared (exit code 13 after 0.6 s), so it was closed. Try again, or choose another monitor.';

test('XR Build that is not elevated reads as no administrator with its token type', () => {
  assert.equal(elevationLine(LIMITED), 'XR Build runs as administrator: no; token elevation type: limited (not elevated).');
});
test('an elevated XR Build with a split token reads as administrator with the full token type', () => {
  assert.equal(elevationLine(ELEVATED), 'XR Build runs as administrator: yes; token elevation type: full (elevated, Windows account control on).');
});
test('an elevation the PC did not answer is said as not read', () => {
  assert.equal(elevationLine(null), 'XR Build runs as administrator: not read (the PC did not answer).');
});

test('the chosen screen is the primary option, or the option holding the saved slot', () => {
  assert.equal(chosenMonitor('primary', OPTIONS).index, 0);
  assert.equal(chosenMonitor(undefined, OPTIONS).index, 0);
  assert.equal(chosenMonitor('slot:monitor-2', OPTIONS).index, 1);
  assert.equal(chosenMonitor('slot:gone', OPTIONS), null);
});

test('a window on the chosen monitor reads as the chosen monitor', () => {
  assert.equal(monitorLine(OPTIONS[1], [{ pid: 19324, device: '\\\\.\\DISPLAY2' }], TWO),
    'Monitor chosen: Display 2, number 2. Window opened on: Display 2 (\\\\.\\DISPLAY2). It is the chosen monitor.');
});
test('a window on another monitor reads as not the chosen monitor', () => {
  assert.equal(monitorLine(OPTIONS[1], [{ pid: 19324, device: '\\\\.\\DISPLAY5' }], TWO),
    'Monitor chosen: Display 2, number 2. Window opened on: SAMSUNG (\\\\.\\DISPLAY5, primary). It is not the chosen monitor.');
});
test('no window and an unread window are told apart', () => {
  assert.match(monitorLine(OPTIONS[0], [], ONE), /Window opened on: no visible window\.$/);
  assert.match(monitorLine(OPTIONS[0], null, ONE), /Window opened on: not read\.$/);
});

test('the launch steps are the times since the press, in the order they happened', () => {
  assert.equal(stepLine([{ name: 'pressed', at: 0 }, { name: 'panel answered', at: 35 }, { name: 'running', at: 1259 }, { name: 'window found', at: 3412 }]),
    'Launch steps: pressed 0 ms, panel answered 35 ms, running 1,259 ms, window found 3,412 ms.');
});

test('a refusal reads with its reason, its exit code and the last lines', () => {
  assert.equal(resultLine({ reason: REFUSAL, exitCode: 13, lines: ['[host] a', '[host] b'] }), `Result: refused. ${REFUSAL} Exit code 13. Last lines: [host] a | [host] b`);
  assert.equal(resultLine(null), 'Result: running.');
});

test('a last line longer than 200 characters is cut so the report stays readable', () => {
  assert.equal(resultLine({ reason: 'The host exited.', exitCode: 1, lines: [`[panel] app-host.exe ${'x'.repeat(300)}`] }), `Result: refused. The host exited. Exit code 1. Last lines: [panel] app-host.exe ${'x'.repeat(200 - '[panel] app-host.exe '.length)}...`);
});

test('processes left after Stop are those not running before the launch', () => {
  const before = [{ pid: 10, name: 'app-host.exe' }];
  assert.equal(leftoverLine(before, [{ pid: 10, name: 'app-host.exe' }]), 'After Stop: no app process is left.');
  assert.equal(leftoverLine(before, [{ pid: 10, name: 'app-host.exe' }, { pid: 77, name: 'chrome.exe' }]), 'After Stop: 1 app process left: chrome.exe (pid 77).');
  assert.match(leftoverLine(null, []), /^After Stop: not read/);
});

test('a refused Browser launch on a chosen monitor reports every reading in one block', () => {
  assert.deepEqual(launchLines({ label: 'Open app', platform: 'browser', elevation: ELEVATED, chosen: OPTIONS[1], windows: null, list: TWO,
    marks: [{ name: 'pressed', at: 0 }, { name: 'panel refused', at: 16500 }], failure: { reason: REFUSAL, exitCode: null, lines: [] }, before: [], after: [] }), [
    'Open app on browser:',
    '  XR Build runs as administrator: yes; token elevation type: full (elevated, Windows account control on).',
    '  Monitor chosen: Display 2, number 2. Window opened on: not read.',
    '  Launch steps: pressed 0 ms, panel refused 16,500 ms.',
    `  Result: refused. ${REFUSAL}`,
    '  After Stop: no app process is left.',
  ]);
});
