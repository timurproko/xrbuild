import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import type { TestContext } from 'node:test';

export const sharing = /^(EPERM|EACCES|EBUSY)$/;

// Release a real read handle at the first replacement boundary, independent of runner timing.
export async function releaseAtFirstRename(t: TestContext, file: string, operation: () => Promise<void>, afterClose?: () => Promise<void>) {
  const reader = await fs.open(file, 'r'), rename = fs.rename;
  let held = true, refused = '';
  const replacement = t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (!held || to !== file) return rename(from, to);
    try { await rename(from, to); }
    catch (error) { refused = (error as NodeJS.ErrnoException).code ?? ''; throw error; }
    finally { held = false; await reader.close(); await afterClose?.(); }
  });
  try { await operation(); }
  finally { replacement.mock.restore(); if (held) await reader.close(); }
  assert.match(refused, sharing, 'Windows refused the atomic replacement while the read handle was open');
  t.diagnostic(`Windows rename returned ${refused} before the read handle closed`);
}
