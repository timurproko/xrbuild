import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { removeHeldFolder } from '../src/held-folder.ts';

/** Keeps `file` in use: on Windows a running copy of waitfor.exe, elsewhere a read-only folder around it. */
async function holdFile(t: TestContext, file: string): Promise<{ pid?: number; release: () => Promise<unknown> }> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  if (process.platform !== 'win32') {
    await fs.writeFile(file, ''); await fs.chmod(path.dirname(file), 0o555);
    const release = () => fs.chmod(path.dirname(file), 0o755);
    onTeardown(t, release);
    return { release };
  }
  await fs.copyFile(path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'waitfor.exe'), file);
  const child = spawn(file, ['/T', '120', `xrbheld${process.pid}`], { stdio: 'ignore', windowsHide: true });
  await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
  const exited = new Promise(resolve => child.once('exit', resolve)), release = async () => { child.kill(); await exited; };
  onTeardown(t, release);
  return { pid: child.pid, release };
}

// fs.rm's own maxRetries repeat at every folder level: with a running program this deep, the browser profile delete
// (maxRetries 2) was still going after two minutes, and maxRetries 3 took 53 s with the program only three folders down.
test('a folder with a program running four folders down is left within seconds, naming it, and removed once it ends', { timeout: 120_000 }, async t => {
  if (process.platform !== 'win32' && process.getuid?.() === 0) return t.skip('root deletes files from read-only folders');
  const root = await temporaryDirectory(t, { prefix: 'held-folder' }), folder = path.join(root, 'profile');
  const file = path.join(folder, 'Default', 'Service Worker', 'CacheStorage', 'holder.exe');
  const held = await holdFile(t, file);
  await fs.writeFile(path.join(folder, 'Default', 'Preferences'), '{}');
  const began = Date.now(), left = await removeHeldFolder(folder), took = Date.now() - began;
  assert.ok(left, 'the folder is left while the program runs');
  assert.ok(took < 30_000, `given up after ${took} ms`);
  assert.ok(existsSync(file));
  if (held.pid) {
    assert.match(left.reason, new RegExp(`^(EPERM|EBUSY), in use by .*PID ${held.pid}\\b`), 'Windows names the program holding the file');
    assert.match(left.error.message, new RegExp(`PID ${held.pid}\\b`));
  }
  await held.release();
  assert.equal(await removeHeldFolder(folder), null);
  assert.equal(existsSync(folder), false);
});
