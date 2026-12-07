// Streaming classic ZIP writer for verified package trees. Node's filesystem calls accept paths past
// Windows MAX_PATH, unlike Windows PowerShell's .NET Framework ZIP APIs, so deep staged trees archive
// wherever their workspace lives. Output stays within what inspectZip admits: no ZIP64 and no extra fields.
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createDeflateRaw, crc32 } from 'node:zlib';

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
