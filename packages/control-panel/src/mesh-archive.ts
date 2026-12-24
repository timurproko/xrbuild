// Reads a packaged mesh runtime archive (`zip-stored-v1`) with the same strict layout rules as the packaged host, so the
// package gates can check every member as the loose file it replaces. Read-only; never extracts.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { digest } from './package-content.ts';
import { hashOnWorker, WORKER_BYTES } from './byte-workers.ts';
import { STORED_ZIP_FORMAT, STORED_ZIP_MAX_MEMBERS } from './zip-writer.ts';

export const MESH_ARCHIVE = 'runtime/hand-mesh/runtime.zip', MESH_MANIFEST = 'runtime/hand-mesh/mesh.json';
export interface StoredZipMember { name: string; offset: number; size: number; crc: number }
const malformed = (rule: string): never => { throw new Error(`Mesh archive malformed: ${rule}`); };

/** Members of a stored classic ZIP in file order, after checking the whole layout: contiguous, stored, no extras. */
export async function readStoredZip(file: string): Promise<StoredZipMember[]> {
  const handle = await fs.open(file, 'r');
  try {
    const size = (await handle.stat()).size;
    const read = async (at: number, length: number) => {
      const buffer = Buffer.alloc(length);
      for (let done = 0; done < length;) { const { bytesRead } = await handle.read(buffer, done, length - done, at + done); if (!bytesRead) malformed('truncated'); done += bytesRead; }
      return buffer;
    };
    if (size < 22 || size >= 0xffffffff) malformed('size');
    const end = await read(size - 22, 22);
    if (end.readUInt32LE(0) !== 0x06054b50 || end.readUInt16LE(4) || end.readUInt16LE(6) || end.readUInt16LE(20)) malformed('end record');
    const count = end.readUInt16LE(8), directorySize = end.readUInt32LE(12), directoryAt = end.readUInt32LE(16);
    if (count !== end.readUInt16LE(10) || count > STORED_ZIP_MAX_MEMBERS || directoryAt + directorySize !== size - 22) malformed('directory bounds');
    const directory = await read(directoryAt, directorySize);
    const members: StoredZipMember[] = [];
    let at = 0, expected = 0, previous: Buffer | undefined;
    for (let index = 0; index < count; index++) {
      if (at + 46 > directory.length || directory.readUInt32LE(at) !== 0x02014b50) malformed('directory entry');
      const flags = directory.readUInt16LE(at + 8), method = directory.readUInt16LE(at + 10), crc = directory.readUInt32LE(at + 16);
      const compressed = directory.readUInt32LE(at + 20), length = directory.readUInt32LE(at + 24), nameLength = directory.readUInt16LE(at + 28);
      if (flags !== 0x0800 || method !== 0 || compressed !== length || directory.readUInt16LE(at + 30) || directory.readUInt16LE(at + 32)
        || directory.readUInt16LE(at + 34) || directory.readUInt16LE(at + 36) || directory.readUInt32LE(at + 38)) malformed('entry must be stored with no extras');
      const raw = directory.subarray(at + 46, at + 46 + nameLength), local = directory.readUInt32LE(at + 42);
      if (raw.length !== nameLength || previous && Buffer.compare(previous, raw) >= 0) malformed('member order');
      const name = new TextDecoder('utf-8', { fatal: true }).decode(raw);
      if (!name || name.startsWith('/') || /[\\:]/.test(name) || name.split('/').some(part => !part || part === '.' || part === '..')) malformed('unsafe member name');
      if (local !== expected) malformed('members must be contiguous');
      const header = await read(local, 30);
      if (header.readUInt32LE(0) !== 0x04034b50 || header.readUInt16LE(6) !== flags || header.readUInt16LE(8) || header.readUInt32LE(14) !== crc
        || header.readUInt32LE(18) !== length || header.readUInt32LE(22) !== length || header.readUInt16LE(26) !== nameLength || header.readUInt16LE(28)
        || !(await read(local + 30, nameLength)).equals(raw)) malformed('local header');
      members.push({ name, offset: local + 30 + nameLength, size: length, crc });
      expected = local + 30 + nameLength + length; at += 46 + nameLength; previous = raw;
    }
    if (at !== directory.length || expected !== directoryAt) malformed('trailing or missing bytes');
    return members;
  } finally { await handle.close(); }
}

/** SHA-256 of a byte range of a file. */
export async function rangeDigest(file: string, offset: number, size: number, signal?: AbortSignal): Promise<string> {
  const hash = createHash('sha256');
  if (size) {
    const handle = await fs.open(file, 'r');
    try {
      if (size > WORKER_BYTES) return await hashOnWorker(handle.fd, offset, offset + size, signal);
      for await (const chunk of handle.createReadStream({ autoClose: false, start: offset, end: offset + size - 1, highWaterMark: 1024 * 1024 })) { signal?.throwIfAborted(); hash.update(chunk as Buffer); }
    } finally { await handle.close(); }
  }
  return hash.digest('hex');
}

export interface ArchivedMeshFile { archive: string; offset: number; size: number; hash: string }
/**
 * The archived mesh members of a staged package tree as `runtime/hand-mesh/<file>` -> range and manifest hash, or null
 * when the tree has no archived mesh. Checks the manifest and archive bytes against the inventory and the member set
 * against the manifest's `files`.
 */
export async function archivedMeshFiles(root: string, declared: Readonly<Record<string, string>>, signal?: AbortSignal): Promise<Map<string, ArchivedMeshFile> | null> {
  if (!Object.hasOwn(declared, MESH_ARCHIVE)) return null;
  const manifestFile = path.join(root, MESH_MANIFEST), archive = path.join(root, MESH_ARCHIVE);
  if (!Object.hasOwn(declared, MESH_MANIFEST) || await digest(manifestFile, signal) !== declared[MESH_MANIFEST]) throw new Error('Mesh archive manifest is missing or changed');
  const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
  const block = manifest?.archive;
  if (block?.format !== STORED_ZIP_FORMAT || block.file !== 'runtime.zip' || block.sha256 !== declared[MESH_ARCHIVE] || !Array.isArray(manifest.files)) throw new Error('Mesh archive manifest does not name the staged archive');
  if ((await fs.stat(archive)).size !== block.size) throw new Error('Mesh archive size changed');
  const hashes = new Map<string, string>(manifest.files.map((file: { file: string; sha256: string }) => [file.file, file.sha256]));
  const members = await readStoredZip(archive);
  if (members.length !== hashes.size || members.some(member => !hashes.has(member.name))) throw new Error('Mesh archive members differ from the manifest inventory');
  // Members are gated as runtime/hand-mesh/<name>: a member cannot take the archive's or the manifest's own path.
  if (members.some(member => ['runtime.zip', 'mesh.json'].includes(member.name.toLowerCase()))) throw new Error('Mesh archive member uses a name reserved beside the archive');
  return new Map(members.map(member => [`runtime/hand-mesh/${member.name}`, { archive, offset: member.offset, size: member.size, hash: hashes.get(member.name)! }]));
}
