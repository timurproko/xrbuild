import './browser-recovery.fixture.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserArguments, waitForBrowserPort, BROWSER_STARTUP_MS, BROWSER_STDERR_BYTES } from './browser-launch.ts';

const alive = () => ({ exitCode: null, signalCode: null });
const ready = '4567\n/devtools/browser/fixture-owned\n';
function clock() {
  let value = 0;
  return { now: () => value, wait: async (ms: number) => { value += ms; }, elapsed: () => value };
}

test('isolated browser arguments retain process ownership on elevated Windows runners', () => {
  const args = browserArguments('C:/test owner/profile');
  assert.ok(args.includes('--do-not-de-elevate'));
  assert.ok(args.includes('--remote-debugging-port=0'));
  assert.equal(args.filter(arg => arg.startsWith('--user-data-dir=')).length, 1);
  assert.ok(args.includes('--user-data-dir=C:/test owner/profile'));
});

test('cold browser readiness can arrive after the previous ten-second cutoff', async () => {
  const time = clock(); let reads = 0;
  const port = await waitForBrowserPort({ ...time, state: alive, stderr: () => '', readPort: async () => {
    reads++; if (time.elapsed() < 12000) throw Object.assign(new Error('not ready'), { code: 'ENOENT' });
    return ready;
  } });
  assert.equal(port, '4567'); assert.equal(time.elapsed(), 12000); assert.equal(reads, 121);
});

test('empty, partial and malformed endpoint files never count as a started browser', async () => {
  const time = clock(), files = ['', '4567\n', '0\n/devtools/browser/id', '65536\n/devtools/browser/id', '4567\nhttp://foreign.invalid/id', ready];
  let reads = 0;
  const port = await waitForBrowserPort({ ...time, state: alive, stderr: () => '', readPort: async () => files[reads++] });
  assert.equal(port, '4567'); assert.equal(reads, files.length); assert.equal(time.elapsed(), 500);
});

test('browser startup has one finite deadline, even when endpoint publication keeps changing', async () => {
  const time = clock(); let reads = 0;
  await assert.rejects(waitForBrowserPort({ ...time, state: alive, stderr: () => '', readPort: async () => `${1000 + reads++}\n` }), /not ready within 30000 ms.*incomplete or invalid/);
  assert.equal(time.elapsed(), BROWSER_STARTUP_MS);
});

test('early browser exit is reported immediately with bounded stderr instead of a generic timeout', async () => {
  const time = clock(); let reads = 0;
  await assert.rejects(waitForBrowserPort({ ...time, state: () => ({ exitCode: 17, signalCode: null }),
    stderr: () => 'discarded-prefix'.repeat(10000) + '\nfatal startup detail', readPort: async () => { reads++; return ready; },
  }), (error: Error) => {
    assert.match(error.message, /exited before readiness \(code 17/);
    assert.match(error.message, /fatal startup detail/);
    assert.ok(Buffer.byteLength(error.message) <= BROWSER_STDERR_BYTES + 300);
    return true;
  });
  assert.equal(reads, 0); assert.equal(time.elapsed(), 0);
});

test('an exit while the endpoint is read cannot turn a stale file into readiness', async () => {
  const time = clock(); let exited = false;
  await assert.rejects(waitForBrowserPort({ ...time, stderr: () => 'exited during publication',
    state: () => ({ exitCode: exited ? 23 : null, signalCode: null }),
    readPort: async () => { exited = true; return ready; },
  }), /code 23.*\n.*exited during publication/s);
  assert.equal(time.elapsed(), 0);
});

test('an endpoint arriving after the absolute startup deadline is not admitted', async () => {
  const time = clock();
  await assert.rejects(waitForBrowserPort({ ...time, state: alive, stderr: () => '',
    readPort: async () => { await time.wait(BROWSER_STARTUP_MS + 1); return ready; },
  }), /not ready within 30000 ms/);
});

test('spawn errors and signals fail promptly without accepting stale port files', async () => {
  for (const state of [
    { error: new Error('fixture executable missing'), exitCode: null, signalCode: null },
    { exitCode: null, signalCode: 'SIGTERM' },
  ]) {
    const time = clock();
    await assert.rejects(waitForBrowserPort({ ...time, state: () => state, stderr: () => '', readPort: async () => { assert.fail('dead browser port must not be read'); } }), /fixture executable missing|signal SIGTERM/);
    assert.equal(time.elapsed(), 0);
  }
});
