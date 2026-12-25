import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import type { TestContext } from 'node:test';

export const sharing = /^(EPERM|EACCES|EBUSY)$/;

// Release a real read handle at the first rename boundary, independent of runner timing. A plain path holds that file
// and waits for a rename over it; `{ held, to }` holds a file inside a folder and waits for the folder's rename to `to`.
export async function releaseAtFirstRename(t: TestContext, target: string | { held: string; to: string }, operation: () => Promise<void>, afterClose?: () => Promise<void>) {
  const { held: file, to: boundary } = typeof target === 'string' ? { held: target, to: target } : target;
  const reader = await fs.open(file, 'r'), rename = fs.rename;
  let held = true, refused = '';
  const replacement = t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (!held || to !== boundary) return rename(from, to);
    try { await rename(from, to); }
    catch (error) { refused = (error as NodeJS.ErrnoException).code ?? ''; throw error; }
    finally { held = false; await reader.close(); await afterClose?.(); }
  });
  try { await operation(); }
  finally { replacement.mock.restore(); if (held) await reader.close(); }
  assert.match(refused, sharing, 'Windows refused the rename while the read handle was open');
  t.diagnostic(`Windows rename returned ${refused} before the read handle closed`);
}
