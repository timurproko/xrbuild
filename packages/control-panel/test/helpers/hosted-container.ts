// Neutral hashed-container fixture: installed paths and storage names are independent.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { TargetBuildOptions } from '../../src/packagers.ts';
import type { HostedArtifactAdapter } from '../../src/hosted-artifact.ts';
export const containerArtifact: HostedArtifactAdapter = {
  plan(input) { return { version: 1, paths: Object.fromEntries(Object.keys(input.built.files).filter(n => input.project.embed !== false || !n.startsWith('app/')).map(n => [n, n])) }; },
  async inspect(file, visit, signal) {
    if ((await fs.stat(file)).size > 16 * 1024 * 1024) throw new Error('Fixture container exceeds bound');
    const { records, blobs } = JSON.parse(await fs.readFile(file, 'utf8'));
    if (!Array.isArray(records) || records.length > 65536) throw new Error('Invalid fixture records');
    for (const record of records) {
      signal?.throwIfAborted();
      const bytes = Buffer.from(blobs[record.blob], 'base64');
      if (createHash('md5').update(bytes).digest('hex') !== record.blob) throw new Error('Fixture native digest mismatch');
      await visit(record.path, (async function* () { yield bytes; })());
    }
  },
};
export async function writeContainer(input: TargetBuildOptions, file: string, change: (data: { records: Array<{ path: string; blob: string }>; blobs: Record<string, string> }) => void = () => {}) {
  const data = { records: [] as Array<{ path: string; blob: string }>, blobs: {} as Record<string, string> };
  for (const name of Object.keys((await containerArtifact.plan(input)).paths)) {
    const bytes = await fs.readFile(path.join(input.built.root, name)), blob = createHash('md5').update(bytes).digest('hex');
    data.records.push({ path: name, blob }); data.blobs[blob] = bytes.toString('base64');
  }
  change(data); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, JSON.stringify(data));
}
