// Bounded classic ZIP reader. Payloads stream; only the bounded central directory is buffered.
import fs from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createInflateRaw } from 'node:zlib';
import { plainPath } from './package-content.ts';
import { installedPath, MAX_INSTALLED_BYTES, type HostedArtifactAdapter } from './hosted-artifact.ts';
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; ++i) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const fail = (reason: string): never => { throw new Error(`Package ZIP: ${reason}`); };
const extraFields = (bytes: Buffer) => {
  for (let at = 0; at < bytes.length;) {
    if (at + 4 > bytes.length) fail('invalid extra fields');
    const kind = bytes.readUInt16LE(at), size = bytes.readUInt16LE(at + 2); at += 4;
    if (kind === 1) fail('ZIP64 is not supported; use a supported archive format');
    // Alternate Unicode paths, links, encryption and opaque vendor records can change
    // extractor semantics. Only non-path timestamp metadata is admitted here.
    if (kind !== 0x5455 && kind !== 0x000a) fail('unsupported ZIP extra field');
    if (at + size > bytes.length) fail('invalid extra field size'); at += size;
  }
};
export const inspectZip: HostedArtifactAdapter['inspect'] = async (file, visit, signal) => {
  const handle = await fs.open(await plainPath(file), 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.size < 22 || stat.size >= 0xffffffff) fail('unsupported archive size (classic ZIP limit is below 4 GiB)');
    const read = async (at: number, size: number) => {
      signal?.throwIfAborted(); if (at < 0 || size < 0 || at + size > stat.size) fail('invalid bounds');
      const bytes = Buffer.alloc(size); let done = 0;
      while (done < size) { const result = await handle.read(bytes, done, size - done, at + done); if (!result.bytesRead) fail('truncated archive'); done += result.bytesRead; }
      return bytes;
    };
    const tailOffset = Math.max(0, stat.size - 65557), tail = await read(tailOffset, stat.size - tailOffset);
    let end = -1;
    for (let i = tail.length - 22; i >= 0; --i) if (tail.readUInt32LE(i) === 0x06054b50 && i + 22 + tail.readUInt16LE(i + 20) === tail.length) { end = i; break; }
    if (end < 0) fail('missing central directory');
    const count = tail.readUInt16LE(end + 10), length = tail.readUInt32LE(end + 12), offset = tail.readUInt32LE(end + 16);
    if (tail.readUInt16LE(end + 4) || tail.readUInt16LE(end + 6) || tail.readUInt16LE(end + 8) !== count || count === 0xffff || length > 32 * 1024 * 1024 || offset + length !== tailOffset + end) fail('unsupported or invalid central directory');
    const directory = await read(offset, length), spans: Array<[number, number]> = [];
    let cursor = 0, total = 0;
    for (let i = 0; i < count; ++i) {
      signal?.throwIfAborted();
      if (cursor + 46 > directory.length || directory.readUInt32LE(cursor) !== 0x02014b50) fail('invalid central member');
      const flags = directory.readUInt16LE(cursor + 8), method = directory.readUInt16LE(cursor + 10), crc = directory.readUInt32LE(cursor + 16), compressed = directory.readUInt32LE(cursor + 20), size = directory.readUInt32LE(cursor + 24);
      const nameSize = directory.readUInt16LE(cursor + 28), extraSize = directory.readUInt16LE(cursor + 30), commentSize = directory.readUInt16LE(cursor + 32), local = directory.readUInt32LE(cursor + 42), mode = directory.readUInt32LE(cursor + 38) >>> 16;
      const next = cursor + 46 + nameSize + extraSize + commentSize;
      if (next > directory.length || directory.readUInt16LE(cursor + 34) || flags & ~0x080e || ![0, 8].includes(method) || compressed === 0xffffffff || size === 0xffffffff || local >= offset) fail('unsupported member metadata');
      const rawName = directory.subarray(cursor + 46, cursor + 46 + nameSize), name = rawName.toString('utf8');
      if (!Buffer.from(name).equals(rawName)) fail('invalid UTF-8 member name');
      const isDirectory = name.endsWith('/'); installedPath(isDirectory ? name.slice(0, -1) : name);
      if (mode & 0xf000 && (mode & 0xf000) !== (isDirectory ? 0x4000 : 0x8000)) fail(`linked or special member ${name}`);
      extraFields(directory.subarray(cursor + 46 + nameSize, cursor + 46 + nameSize + extraSize));
      const header = await read(local, 30);
      if (header.readUInt32LE(0) !== 0x04034b50 || header.readUInt16LE(6) !== flags || header.readUInt16LE(8) !== method) fail(`inconsistent local member ${name}`);
      const localNameSize = header.readUInt16LE(26), localExtraSize = header.readUInt16LE(28), start = local + 30 + localNameSize + localExtraSize;
      if (start + compressed > offset) fail(`invalid member bounds ${name}`);
      const localFields = await read(local + 30, localNameSize + localExtraSize);
      if (!localFields.subarray(0, localNameSize).equals(rawName)) fail(`inconsistent member name ${name}`);
      extraFields(localFields.subarray(localNameSize));
      if (!(flags & 8) && (header.readUInt32LE(14) !== crc || header.readUInt32LE(18) !== compressed || header.readUInt32LE(22) !== size)) fail(`inconsistent member size ${name}`);
      let memberEnd = start + compressed;
      if (flags & 8) {
        const descriptor = await read(memberEnd, 12), signed = descriptor.readUInt32LE(0) === 0x08074b50;
        const values = signed ? (await read(memberEnd, 16)).subarray(4) : descriptor;
        if (values.readUInt32LE(0) !== crc || values.readUInt32LE(4) !== compressed || values.readUInt32LE(8) !== size) fail(`inconsistent data descriptor ${name}`);
        memberEnd += signed ? 16 : 12;
      }
      if (memberEnd > offset) fail(`invalid member end ${name}`);
      spans.push([local, memberEnd]); total += size;
      if (total > MAX_INSTALLED_BYTES) fail('expanded archive exceeds size limit');
      async function* range() { for (let at = start; at < start + compressed;) { const bytes = await read(at, Math.min(65536, start + compressed - at)); at += bytes.length; yield bytes; } }
      async function* content() {
        const source = Readable.from(range()), inflate = method === 8 ? createInflateRaw() : null;
        if (inflate) { source.on('error', error => inflate.destroy(error)); source.pipe(inflate); }
        let actual = 0, check = 0xffffffff;
        try {
          for await (const chunk of inflate ?? source) {
            signal?.throwIfAborted(); actual += chunk.length;
            if (actual > size) fail(`expanded member exceeds declared size ${name}`);
            for (const byte of chunk) check = crcTable[(check ^ byte) & 255] ^ (check >>> 8);
            yield chunk;
          }
          if (actual !== size || ((check ^ 0xffffffff) >>> 0) !== crc || inflate && inflate.bytesWritten !== compressed) fail(`member size/CRC mismatch ${name}`);
        } finally { source.destroy(); inflate?.destroy(); }
      }
      await visit(name, content()); cursor = next;
    }
    if (cursor !== directory.length) fail('central member count mismatch');
    spans.sort((a, b) => a[0] - b[0]);
    if ((spans.length ? spans[0][0] !== 0 || spans[spans.length - 1][1] !== offset : offset !== 0)) fail('unaccounted ZIP bytes');
    for (let i = 1; i < spans.length; ++i) if (spans[i][0] !== spans[i - 1][1]) fail('overlapping members or unaccounted ZIP bytes');
  } finally { await handle.close(); }
};
