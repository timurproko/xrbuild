import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '../test-runner/temp.mjs';
import { embeddedPage, headsetPackageCheck, headsetPackageIdentity, offHeadVerdict } from './headset-package.mjs';

const ID = headsetPackageIdentity.id;

test('the 3-minute read sends Host localhost:<port>, which the embedded server requires', async t => {
  const hosts = [];
  const server = http.createServer((request, response) => {
    hosts.push(request.headers.host);
    if (request.headers.host !== `localhost:${server.address().port}`) { response.writeHead(403).end('Forbidden'); return; }
    response.writeHead(200).end('<html></html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  assert.ok(await embeddedPage(port) > 0);
  assert.deepEqual(hosts, [`localhost:${port}`]);
  // fetch cannot set Host, so it would have reached the server as 127.0.0.1 and been refused.
  assert.equal((await fetch(`http://127.0.0.1:${port}/`, { headers: { host: `localhost:${port}` } })).status, 403);
  assert.equal(await embeddedPage(1, 500), 0, 'no server: no answer');
});

test('the off-head result says whether the device slept or the server stopped', () => {
  assert.match(offHeadVerdict('Asleep', true), /^Device asleep: .*still running/);
  assert.match(offHeadVerdict('Awake', false), /^Server stopped: .*Awake.*gone/);
  assert.match(offHeadVerdict(null, null), /^Server stopped: .*could not be read/);
});

function quest(events) {
  let wakefulness = 'Asleep';
  const out = stdout => ({ stdout });
  return async (_adb, args) => {
    if (args[0] === 'devices') return out('List of devices attached\nQUEST1 device usb:1\n');
    const [verb, ...rest] = args.slice(2), line = rest.join(' ');
    if (verb === 'install') { events.push('install'); return out('Success'); }
    if (verb === 'uninstall') { events.push('uninstall'); return out('Success'); }
    if (verb === 'get-state') return out('device');
    if (verb === 'logcat') return out([
      '01-01 10:00:00.000 1 1 I Other: unrelated line', `01-01 10:00:01.000 2 2 E AndroidRuntime: FATAL EXCEPTION in ${ID}`,
      '01-01 10:00:02.000 3 3 I TWA: TWA verification failed', '01-01 10:00:03.000 4 4 I Other: password=hunter2 in nothing related'].join('\n'));
    if (line === 'dumpsys package ' + ID) return out('    versionName=7.0.0');
    if (line.startsWith('dumpsys power')) return out(`mWakefulness=${wakefulness}`);
    if (line.startsWith('input keyevent')) { events.push('wake'); wakefulness = 'Awake'; return out(''); }
    if (line.startsWith('dumpsys activity activities')) return out([`  * Task{1 #7 A=10000:${ID} U=0}`, '  noise line', '  mResumedActivity: ActivityRecord{1 u0 com.oculus.browser/.Other t3}'].join('\n'));
    if (verb === 'shell' && rest[0] === 'monkey') { events.push('monkey'); return out('Events injected: 1'); }
    return out('');
  };
}

test('the package check waits for Headset on and a awake Quest before opening, and saves activity and logcat lines when the app does not open', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const root = await temporaryDirectory(t, { prefix: 'headset-package-check' });
  await fs.mkdir(path.join(root, 'builds'));
  const zip = path.join(root, 'builds', 'package.apk');
  await fs.writeFile(zip, 'apk');
  const events = [], recorded = [];
  const api = async (_port, method, route) => {
    if (route.startsWith('/api/headset/device')) return { quest: { transport: 'usb' } };
    if (route.endsWith('/portable-run/build')) return { receipt: 'receipt' };
    if (route.endsWith('/portable-run')) return { platform: 'headset' };
    if (route === '/api/jobs/1') return { state: 'done', result: { zip } };
    if (method === 'POST') return { id: 1 };
    return { manifest: { plugins: {} }, manifestMtimeMs: 1 };
  };
  const run = { port: 1, id: 'demo', workspace: root, packageAdb: 'adb', testPackage: { apk: zip, sha256: '0', version: '7.0.0' }, exec: quest(events), log: { record: line => recorded.push(line) }, wear: { begin() { events.push('wear'); }, end() {} } };
  const only = part => part === 'library';
  const answer = async (question, choices) => { events.push(choices[0]); return choices[0]; };
  const sleep = async ms => t.mock.timers.tick(ms);
  await assert.rejects(headsetPackageCheck(run, () => {}, api, sleep, { begin: only, wants: only, answer }), /resumed WebXRCustomTabActivity was not found/);
  assert.deepEqual(events.slice(0, 4), ['wear', 'Yes', 'wake', 'monkey'], 'the app opens only after the answer and a wake');
  const log = recorded.join('\n');
  assert.match(log, /Activity line: \* Task\{1 #7 A=10000:dev\.embeddedcheck\.app/);
  assert.match(log, /Activity line: mResumedActivity: .*com\.oculus\.browser/);
  assert.match(log, /Logcat line: .*AndroidRuntime/);
  assert.match(log, /Logcat line: .*TWA verification failed/);
  assert.doesNotMatch(log, /hunter2|unrelated line|noise line/);
  assert.ok(!events.includes('install') && !events.includes('uninstall'), 'the check keeps the test app Prerequisites installed');
});
