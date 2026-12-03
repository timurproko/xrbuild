// Capability metadata is consistency evidence, never authority inferred from a plugin flag or exit code.
import fs from 'node:fs/promises';
import path from 'node:path';
import { digest, plainPath } from './package-content.ts';
import { PREREQUISITE_CAPABILITY, prerequisiteKeys } from './user-prerequisite.ts';
import type { DeliveryTarget } from './packagers.ts';
import { resourceHash } from './prerequisite-resources.ts';

export const PREREQUISITE_UPDATE = 'Update the host and target for user-supplied prerequisite support; native first-run execution is not available in this foundation release';
// No native consumer ships in this part. Only reviewed native artifact sets can be enrolled by a later implementation.
const AUDITED_HOSTS: ReadonlySet<string> = new Set();
export function prerequisiteHostMetadata(value: unknown, artifacts: Readonly<Record<string, string>>, resources: Readonly<Record<string, string>>) {
  prerequisiteKeys(value, ['version', 'capabilities', 'files', 'resources']);
  if (value.version !== 1 || JSON.stringify(value.capabilities) !== JSON.stringify([PREREQUISITE_CAPABILITY])
    || JSON.stringify(Object.keys(artifacts).sort()) !== JSON.stringify(['mesh-supervisor.exe', 'xrb-host.exe'])) throw new Error(PREREQUISITE_UPDATE);
  for (const [field, expected] of [['files', artifacts], ['resources', resources]] as const) {
    prerequisiteKeys(value[field], Object.keys(expected));
    const actual = value[field] as Record<string, unknown>;
    if (Object.keys(actual).length !== Object.keys(expected).length || Object.entries(expected).some(([name, hash]) => !/^[a-f0-9]{64}$/.test(hash) || actual[name] !== hash)) throw new Error(PREREQUISITE_UPDATE);
  }
  return structuredClone(value);
}
export async function assertPrerequisiteHost(runtimeDir: string, resources: Readonly<Record<string, string>>) {
  try {
    const file = await plainPath(path.join(runtimeDir, 'host-prerequisites.json'));
    if ((await fs.stat(file)).size > 16384) throw new Error(PREREQUISITE_UPDATE);
    const before = await digest(file), handle = await fs.open(file, 'r');
    let value: unknown;
    try {
      const buffer = Buffer.alloc(16385); let size = 0;
      while (size < buffer.length) { const read = await handle.read(buffer, size, buffer.length - size, null); if (!read.bytesRead) break; size += read.bytesRead; }
      if (size > 16384 || (await handle.stat()).nlink !== 1) throw new Error(PREREQUISITE_UPDATE);
      value = JSON.parse(buffer.subarray(0, size).toString('utf8'));
    } finally { await handle.close(); }
    const artifacts = { 'xrb-host.exe': await digest(path.join(runtimeDir, 'xrb-host.exe')), 'mesh-supervisor.exe': await digest(path.join(runtimeDir, 'mesh-supervisor.exe')) };
    prerequisiteHostMetadata(value, artifacts, resources);
    if (await digest(file) !== before || !AUDITED_HOSTS.has(resourceHash(JSON.stringify({ artifacts, resources })))) throw new Error(PREREQUISITE_UPDATE);
  } catch { throw new Error(PREREQUISITE_UPDATE); }
}
export function assertPrerequisiteTarget(target: DeliveryTarget) {
  if (target.prerequisites?.version !== 1 || Object.keys(target.prerequisites).some(k => k !== 'version') || !target.artifact || !target.needs?.built || target.needs.source)
    throw new Error(`Target ${target.name}: ${PREREQUISITE_UPDATE}`);
}
