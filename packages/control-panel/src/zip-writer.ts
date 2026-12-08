// Streaming classic ZIP writer for verified package trees. Node's filesystem calls accept paths past
// Windows MAX_PATH, unlike Windows PowerShell's .NET Framework ZIP APIs, so deep staged trees archive
// wherever their workspace lives. Output stays within what inspectZip admits: no ZIP64 and no extra fields.
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createDeflateRaw, crc32 } from 'node:zlib';
import { createHash } from 'node:crypto';

const CLASSIC_LIMIT = 0xffffffff, MAX_ENTRIES = 0xfffe, UTF8 = 0x0800;
const fail = (reason: string): never => { throw new Error(reason); };

/** Regular files below root, as forward-slash names in byte order. Links and special files are refused. */
async function listFiles(root: string): Promise<string[]> {
  const names: string[] = [];
  const visit = async (folder: string, prefix: string) => {
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (entry.isDirectory()) await visit(path.join(folder, entry.name), `${name}/`);
      else if (entry.isFile()) names.push(name);
      else fail(`linked or special file ${name}`);
    }
  };
  await visit(root, '');
  return names.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}

function dosTime(date: Date): { time: number; date: number } {
  const year = Math.min(Math.max(date.getFullYear(), 1980), 2107);
  return { time: date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1, date: year - 1980 << 9 | date.getMonth() + 1 << 5 | date.getDate() };
}

/** Writes every regular file below folder into a new classic ZIP at file, refusing an existing file. */
export async function writeFolderZip(folder: string, file: string): Promise<void> {
  const root = path.resolve(folder), names = await listFiles(root);
  if (names.length > MAX_ENTRIES) fail(`${names.length} files exceed the classic ZIP entry limit`);
  const handle = await fs.open(file, 'wx');
  let offset = 0, written = false;
  const patch = async (bytes: Buffer, at: number) => {
    for (let done = 0; done < bytes.length;) done += (await handle.write(bytes, done, bytes.length - done, at + done)).bytesWritten;
  };
  const write = async (bytes: Buffer) => { await patch(bytes, offset); offset += bytes.length; };
  try {
    const central: Buffer[] = [];
    for (const name of names) {
      const source = path.join(root, ...name.split('/')), stat = await fs.stat(source);
      if (stat.size >= CLASSIC_LIMIT) fail(`${name} exceeds the classic ZIP member size limit`);
      const raw = Buffer.from(name, 'utf8'), stamp = dosTime(stat.mtime), local = offset;
      if (local >= CLASSIC_LIMIT) fail('archive exceeds the classic ZIP size limit');
      const header = Buffer.alloc(30);
      header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(UTF8, 6); header.writeUInt16LE(8, 8);
      header.writeUInt16LE(stamp.time, 10); header.writeUInt16LE(stamp.date, 12); header.writeUInt16LE(raw.length, 26);
      await write(Buffer.concat([header, raw]));
      let crc = 0, size = 0, compressed = 0;
      const deflate = createDeflateRaw({ level: 6 }), input = createReadStream(source);
      input.on('data', chunk => { crc = crc32(chunk as Buffer, crc); size += chunk.length; });
      input.on('error', error => deflate.destroy(error));
      input.pipe(deflate);
      // A failed write or size limit leaves the member early: close the source file as well as the deflater.
      try { for await (const chunk of deflate) { compressed += chunk.length; if (offset + chunk.length >= CLASSIC_LIMIT) fail('archive exceeds the classic ZIP size limit'); await write(chunk); } }
      finally { input.destroy(); deflate.destroy(); }
      if (size !== stat.size) fail(`${name} changed while it was archived`);
      const sizes = Buffer.alloc(12); sizes.writeUInt32LE(crc >>> 0, 0); sizes.writeUInt32LE(compressed, 4); sizes.writeUInt32LE(size, 8);
      await patch(sizes, local + 14);
      const entry = Buffer.alloc(46);
      entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(UTF8, 8); entry.writeUInt16LE(8, 10);
      entry.writeUInt16LE(stamp.time, 12); entry.writeUInt16LE(stamp.date, 14); sizes.copy(entry, 16); entry.writeUInt16LE(raw.length, 28); entry.writeUInt32LE(local, 42);
      central.push(entry, raw);
    }
    const directory = Buffer.concat(central), start = offset;
    if (start + directory.length >= CLASSIC_LIMIT) fail('archive exceeds the classic ZIP size limit');
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10);
    end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(start, 16);
    await write(Buffer.concat([directory, end]));
    written = true;
  } finally {
    await handle.close();
    if (!written) await fs.unlink(file).catch(() => {});
  }
}

/** The mesh runtime archive format the packaged host unpacks (`zip-stored-v1`). */
export const STORED_ZIP_FORMAT = 'zip-stored-v1';
/** The host's mesh inventory limit; below the classic ZIP limit of 65,535 members. */
export const STORED_ZIP_MAX_MEMBERS = 32768;
export interface StoredMember { name: string; source: string; hash: string }
const FIXED_DATE = 1 << 5 | 1; // 1980-01-01, time 00:00:00

/**
 * Writes a reproducible stored classic ZIP: members sorted by UTF-8 bytes, method 0, flags 0x0800 only, fixed
 * time, no extra fields, comments or folders, each local header followed by its data and nothing after the end record.
 * Every member's bytes are checked against its SHA-256 while written. Refuses an existing file and any input past the
 * classic ZIP limits, with the limit named. Returns the archive's size and SHA-256.
 */
export interface StoredZipOptions { signal?: AbortSignal; progress?: { add(bytes: number, item: string): void }; /** Names, compared case-insensitively, that no member may have. */ reserved?: readonly string[]; /** Tests only: a smaller byte limit. */ limitBytes?: number }
export async function writeStoredZip(input: readonly StoredMember[], file: string, label: string, options: StoredZipOptions = {}): Promise<{ size: number; sha256: string; members: number; bytes: number }> {
  const { signal, progress } = options, limit = Math.min(options.limitBytes ?? CLASSIC_LIMIT, CLASSIC_LIMIT);
  const members = [...input].sort((a, b) => Buffer.compare(Buffer.from(a.name), Buffer.from(b.name)));
  if (members.length > STORED_ZIP_MAX_MEMBERS) fail(`${label} has ${members.length.toLocaleString('en-US')} files; an archived runtime holds at most ${STORED_ZIP_MAX_MEMBERS.toLocaleString('en-US')} (the mesh inventory limit, below the classic ZIP limit of 65,535 members)`);
  const seen = new Set<string>(), reserved = new Set((options.reserved ?? []).map(name => name.toLowerCase()));
  for (const member of members) {
    const name = member.name;
    if (!name || name.startsWith('/') || /[\\:]/.test(name) || name.split('/').some(part => !part || part === '.' || part === '..') || Buffer.byteLength(name) > 0xffff) fail(`${label}: unsafe archive member name ${JSON.stringify(name)}`);
    if (reserved.has(name.toLowerCase())) fail(`${label}: a runtime file cannot be named ${name}; that name is reserved beside the archive`);
    if (seen.has(name.toLowerCase())) fail(`${label}: duplicate archive member ${name}`);
    seen.add(name.toLowerCase());
  }
  let total = 0;
  const sizes: number[] = [];
  for (const member of members) {
    const stat = await fs.stat(member.source);
    if (!stat.isFile()) fail(`${label}: ${member.name} is not a regular file`);
    sizes.push(stat.size); total += 30 + Buffer.byteLength(member.name) + stat.size + 46 + Buffer.byteLength(member.name);
  }
  if (total + 22 >= limit) fail(`${label} needs a ${Math.ceil((total + 22) / 1048576).toLocaleString('en-US')} MB archive; an archived runtime must stay below 4 GiB (the classic ZIP limit)`);
  const handle = await fs.open(file, 'wx');
  let offset = 0, written = false, bytes = 0;
  const patch = async (data: Buffer, at: number) => { for (let done = 0; done < data.length;) done += (await handle.write(data, done, data.length - done, at + done)).bytesWritten; };
  const write = async (data: Buffer) => { await patch(data, offset); offset += data.length; };
  try {
    const central: Buffer[] = [];
    for (let index = 0; index < members.length; index++) {
      signal?.throwIfAborted();
      const member = members[index], raw = Buffer.from(member.name, 'utf8'), size = sizes[index], local = offset;
      const header = Buffer.alloc(30);
      header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(UTF8, 6); header.writeUInt16LE(0, 8);
      header.writeUInt16LE(0, 10); header.writeUInt16LE(FIXED_DATE, 12); header.writeUInt32LE(size, 18); header.writeUInt32LE(size, 22); header.writeUInt16LE(raw.length, 26);
      await write(Buffer.concat([header, raw]));
      let crc = 0, read = 0;
      const hash = createHash('sha256');
      const source = await fs.open(member.source, 'r');
      try {
        const buffer = Buffer.allocUnsafe(1024 * 1024);
        for (;;) {
          signal?.throwIfAborted();
          const { bytesRead } = await source.read(buffer, 0, buffer.length, null);
          if (!bytesRead) break;
          const chunk = buffer.subarray(0, bytesRead);
          read += bytesRead; if (read > size) break;
          crc = crc32(chunk, crc); hash.update(chunk); await write(chunk);
        }
      } finally { await source.close(); }
      if (read !== size || hash.digest('hex') !== member.hash) fail(`${label}: ${member.name} changed while it was archived`);
      const crcBytes = Buffer.alloc(4); crcBytes.writeUInt32LE(crc >>> 0, 0);
      await patch(crcBytes, local + 14);
      const entry = Buffer.alloc(46);
      entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(UTF8, 8); entry.writeUInt16LE(0, 10);
      entry.writeUInt16LE(0, 12); entry.writeUInt16LE(FIXED_DATE, 14); entry.writeUInt32LE(crc >>> 0, 16); entry.writeUInt32LE(size, 20); entry.writeUInt32LE(size, 24);
      entry.writeUInt16LE(raw.length, 28); entry.writeUInt32LE(local, 42);
      central.push(entry, raw);
      bytes += size; progress?.add(size, member.name);
    }
    const directory = Buffer.concat(central), start = offset;
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(members.length, 8); end.writeUInt16LE(members.length, 10);
    end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(start, 16);
    await write(Buffer.concat([directory, end]));
    written = true;
  } finally {
    await handle.close();
    if (!written) await fs.unlink(file).catch(() => {});
  }
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(file)) { signal?.throwIfAborted(); digest.update(chunk as Buffer); }
  return { size: offset, sha256: digest.digest('hex'), members: members.length, bytes };
}
