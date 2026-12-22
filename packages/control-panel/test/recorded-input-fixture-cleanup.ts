import fs from 'node:fs/promises';

// Test-only cleanup: a failed command/proof must not bypass disposal of later resources.
export async function finishRecordedInputFixture(actions: readonly (() => void | Promise<void>)[]): Promise<void> {
  const errors: unknown[] = [];
  for (const action of actions) {
    try { await action(); } catch (error) { errors.push(error); }
  }
  // Preserve every failure AFTER all resources have had their cleanup opportunity.
  if (errors.length) throw new AggregateError(errors, 'Recorded-input fixture cleanup failed');
}

// libuv's Windows open flag for share mode 0 (UV_FS_O_EXLOCK in uv/win.h); node:fs does not export it.
const EXCLUSIVE_OPEN = 0x10000000;
/**
 * Resolves once no process holds `file` open, or when it does not exist. A CEF host's helper processes keep its
 * cache's chrome_debug.log open without delete sharing until the host's job ends them, which can finish after the
 * host itself has exited; removing the folder before that fails with EBUSY. An exclusive open succeeds only when no
 * other handle remains, and it changes nothing, so a kept folder still holds the log. Windows only.
 */
export async function waitForFileRelease(file: string, timeoutMs = 10_000): Promise<void> {
  const end = performance.now() + timeoutMs;
  for (;;) {
    try { await (await fs.open(file, fs.constants.O_RDONLY | EXCLUSIVE_OPEN)).close(); return; }
    catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') return;
      if (code !== 'EBUSY') throw error;
      if (performance.now() > end) throw new Error(`${file} was still open in another process ${timeoutMs} ms after its owner exited`, { cause: error });
    }
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}
