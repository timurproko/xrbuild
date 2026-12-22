// The ask behind these tests: one standard script for PC checks, where the person picks a check by an argument or a
// menu number, the script starts the app, and every log lands in the script's own folder to send back.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { logFileFor, parseCommand, recordingCue } from './pc-checks.mjs';

const folder = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(folder, 'pc-checks.mjs');

test('a check is picked by its name or by its menu number, with options after it', () => {
  assert.equal(parseCommand(['sync']).check, 'sync');
  const typed = parseCommand(['2', '--app', 'Launcher']);
  assert.equal(typed.check, 'delay');
  assert.equal(typed.app, 'Launcher');
  assert.equal(parseCommand(['1']).check, 'hands');
  assert.equal(parseCommand(['3']).check, 'sync');
  assert.equal(parseCommand(['4', '--seconds', '30']).check, 'record');
});

test('an unknown check or option is refused with the reason the menu shows', () => {
  assert.throws(() => parseCommand(['9']), /There is no check 9\. Choose 1 \(hands\), 2 \(delay\), 3 \(sync\), 4 \(record\)\./);
  assert.throws(() => parseCommand(['hands', '--seconds', '5']), /--seconds must be a whole number from 10 to 600\./);
  assert.throws(() => parseCommand(['delay', '--seconds', '30']), /--seconds applies to the hands and record checks only\./);
  assert.throws(() => parseCommand(['hands', '--render', '60', '--tracking', '30', '--step', '10']), /apply to the sync check only/);
});

test('a run writes its log into the folder of the script, and Git leaves that log out of the checkout', () => {
  const log = logFileFor('hands', parseCommand(['hands']).out, new Date(2026, 11, 22, 20, 11, 57));
  assert.equal(log, path.join(folder, 'pc-check-hands-2026-12-22-201157.txt'));
  const timeline = log.replace(/\.txt$/, '-hand-timeline.json');
  const recording = path.join(folder, 'pc-check-record-2026-12-22-201157-recording', 'manifest.json');
  // check-ignore exits 0 for an ignored path and 1 for a path Git would show as a change.
  const ignored = file => { try { execFileSync('git', ['check-ignore', '-q', file], { cwd: folder, stdio: 'ignore' }); return true; } catch { return false; } };
  assert.equal(ignored(log), true);
  assert.equal(ignored(timeline), true);
  assert.equal(ignored(recording), true);
  assert.equal(ignored(script), false);
  assert.equal(ignored(path.join(folder, 'pc-checks.cmd')), false);
});

// The ask for the recording: hold the hand still, then move it slowly, then fast, so the replay has rest and motion.
test('a 20-second recording prompts still, then slow, then fast moves', () => {
  assert.equal(recordingCue(0, 20), 'Hold your hand still in front of the cameras.');
  assert.equal(recordingCue(6, 20), 'Hold your hand still in front of the cameras.');
  assert.equal(recordingCue(7, 20), 'Now move your hand slowly.');
  assert.equal(recordingCue(13, 20), 'Now move your hand slowly.');
  assert.equal(recordingCue(14, 20), 'Now move your hand fast, half a metre per second or more.');
  assert.equal(recordingCue(25, 20), 'Now move your hand fast, half a metre per second or more.');
});

test('a check that cannot reach the panel still writes its log, saying why it stopped', async t => {
  const out = await temporaryDirectory(t, { prefix: 'pc-checks' });
  const port = await new Promise((resolve, reject) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
    server.on('error', reject);
  });
  const child = spawn(process.execPath, [script, 'hands', '--port', String(port), '--out', out], { env: { ...process.env, XRB_PC_CHECKS_UNATTENDED: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  const code = await new Promise(resolve => child.on('exit', resolve));
  assert.equal(code, 1);
  const logs = fs.readdirSync(out);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^pc-check-hands-\d{4}-\d{2}-\d{2}-\d{6}\.txt$/);
  const text = fs.readFileSync(path.join(out, logs[0]), 'utf8');
  assert.match(text, /Step 1 of 5: finding the XR Build control panel/);
  assert.match(text, new RegExp(`Stopped: No XR Build panel answers on port ${port}\\. Open that panel, then run this again\\.`));
  assert.match(text, /The check stopped\. Send this file to the agent; it says why:/);
  assert.match(stdout, /Stopped: No XR Build panel answers/);
});
