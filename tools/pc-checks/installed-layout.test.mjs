import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { temporaryDirectory } from '../test-runner/temp.mjs';
import { captureInstalledPackage } from './installed-package.mjs';
import { RunLog } from './engine.mjs';

const host = fileURLToPath(new URL('./fixtures/installed-host.mjs', import.meta.url));
const windows = { skip: process.platform !== 'win32' };

async function capture(t, domain, state) {
  const root = await temporaryDirectory(t, { prefix: 'installed-layout' });
  const install = path.join(root, 'Installed', 'Showroom');
  const exe = path.join(install, 'Showroom.exe');
  const local = path.join(root, 'Local'), low = path.join(root, 'LocalLow');
  const data = path.join(domain === null ? local : low, domain ?? 'Apps', 'Showroom');
  const old = path.join(local, domain === null ? 'Showroom' : 'Apps/Showroom', 'logs', 'host.log');
  const current = path.join(data, 'logs', 'host.log');
  const cache = path.join(data, 'cache', 'hand-tensorrt', 'tracker.engine');
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  fs.writeFileSync(cache, 'existing cache for this package');
  fs.mkdirSync(install, { recursive: true });
  fs.copyFileSync(process.execPath, exe);
  fs.writeFileSync(path.join(install, 'app.json'), JSON.stringify({ packageStorage: { version: 1, domain, packageId: 'Showroom' }, appVersion: '1.0.0' }));
  fs.mkdirSync(path.dirname(old), { recursive: true });
  fs.writeFileSync(old, 'older root must not be used\n');
  fs.mkdirSync(path.dirname(current), { recursive: true });
  fs.writeFileSync(current, state === 'stale' ? [
    `    0.001 [host] app-host start, exe dir ${install}`,
    `    0.002 [host] data ${data}, logs ${path.dirname(current)}`,
    '    7.554 [hands] Tracking hand frames', '',
  ].join('\n') : 'older log at selected root\n');
  const report = new RunLog(path.join(root, 'capture.txt'));
  const env = { ...process.env, LOCALAPPDATA: local, TEST_LOCALLOW: low };
  const run = captureInstalledPackage(exe, { seconds: 0, waitSeconds: 20, log: report, step: line => report.say(line), move: 'Move a hand.' }, {
    env,
    knownFolder: async assigned => assigned ? low : local,
    launch: (file, args, options) => spawn(file, [host, ...args], { ...options, stdio: 'pipe', env: { ...options.env, TEST_INSTALLED_HOST_STATE: state } }),
    close: child => child.stdin.end(),
  });
  return { run, old, current, cache, report };
}

for (const domain of [null, 'Example Company']) {
  test(`approved installed capture uses only the fresh ${domain === null ? 'unassigned' : 'assigned'} package log`, windows, async t => {
    const result = await capture(t, domain, 'running');
    assert.match((await result.run).results[0], /reported hand frames/);
    const report = fs.readFileSync(result.report.file, 'utf8');
    assert.ok(report.includes(`host.log of this installed run (${result.current}):\n${fs.readFileSync(result.current, 'utf8').trimEnd()}`));
    assert.doesNotMatch(report, /older root must not be used/);
    assert.equal(fs.readFileSync(result.old, 'utf8'), 'older root must not be used\n');
    assert.equal(fs.readFileSync(result.cache, 'utf8'), 'existing cache for this package');
  });
  test(`approved installed capture rejects a stale ${domain === null ? 'unassigned' : 'assigned'} package log`, windows, async t => {
    const result = await capture(t, domain, 'stale');
    await assert.rejects(result.run, /The log was not replaced by this launch/);
    assert.doesNotMatch(fs.readFileSync(result.report.file, 'utf8'), /host\.log of this installed run/);
    assert.equal(fs.readFileSync(result.old, 'utf8'), 'older root must not be used\n');
  });
}
