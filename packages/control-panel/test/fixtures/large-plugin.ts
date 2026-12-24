import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

export const MiB = 1024 * 1024;
export const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/**
 * A plugin's model file well above WORKER_BYTES: bytes no decoding reads as text, an author path in UTF-16 at an odd
 * offset and the build tool's name across a 1 MiB read boundary.
 */
export async function largePlugin(t: TestContext, size = 24 * MiB) {
  const root = await temporaryDirectory(t, { prefix: 'byte-workers' });
  const bytes = Buffer.alloc(size);
  for (let i = 0; i < size; i++) bytes[i] = 0x80 | (i * 31 & 0x7f);
  Buffer.from('C:\\Users\\author\\build\\tracker.pdb\0', 'utf16le').copy(bytes, 9 * MiB + 1);
  Buffer.from('xrb_tracker', 'latin1').copy(bytes, 17 * MiB - 4);
  const relative = 'plugins/tracker/model.bin', file = path.join(root, relative);
  await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, bytes);
  return { root, file, relative, bytes, declared: { [relative]: sha256(bytes) } };
}
