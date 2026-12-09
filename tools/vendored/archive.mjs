// Reads an upstream archive (.tgz / .tar.gz, plain .tar or .zip) in memory into a Map of regular-file path -> bytes.
// Links, devices and folders are not files and are left out. Nothing is written to disk, so no entry can escape.
import { gunzipSync, inflateRawSync } from 'node:zlib';

const MAX_TOTAL = 512 * 1024 * 1024;

const clean = (name) => name.replace(/^\.\//, '');

function add(out, name, bytes, total) {
  const p = clean(name);
  if (!p || p.endsWith('/')) return total;
  if (out.has(p)) throw new Error(`archive lists "${p}" twice`);
  total += bytes.length;
  if (total > MAX_TOTAL) throw new Error('archive is larger than the reader allows');
  out.set(p, bytes);
  return total;
}

function cString(buf, start, len) {
  const end = buf.indexOf(0, start);
  return buf.subarray(start, end < 0 || end > start + len ? start + len : end).toString('utf8');
}

export function readTar(buf) {
  const out = new Map();
  let offset = 0, total = 0, longName = null, paxPath = null;
  while (offset + 512 <= buf.length) {
    const h = buf.subarray(offset, offset + 512);
    if (h.every((b) => b === 0)) break;
    const size = parseInt(cString(h, 124, 12).trim() || '0', 8);
    if (!Number.isSafeInteger(size) || size < 0) throw new Error('malformed tar header');
    const type = String.fromCharCode(h[156] || 48);
    const magic = cString(h, 257, 6);
    let name = cString(h, 0, 100);
    if (magic.startsWith('ustar')) { const prefix = cString(h, 345, 155); if (prefix) name = `${prefix}/${name}`; }
    const data = buf.subarray(offset + 512, offset + 512 + size);
    if (data.length !== size) throw new Error('truncated tar archive');
    offset += 512 + Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = cString(data, 0, data.length); continue; }
    if (type === 'x') {
      for (const rec of data.toString('utf8').split('\n')) {
        const m = /^\d+ path=(.*)$/.exec(rec);
        if (m) paxPath = m[1];
      }
      continue;
    }
    if (type === 'g') continue;
    const full = paxPath ?? longName ?? name;
    paxPath = null; longName = null;
    if (type === '0' || type === '7') total = add(out, full, Buffer.from(data), total);
  }
  return out;
}

export function readZip(buf) {
  const out = new Map();
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('zip archive has no central directory');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || p === 0xffffffff) throw new Error('zip64 archives are not supported');
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('malformed zip central directory');
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const external = buf.readUInt32LE(p + 38), local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    // Unix symlinks (mode 0120000 in the high word) are not regular files.
    if (((external >>> 16) & 0o170000) === 0o120000) continue;
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error('malformed zip local header');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + compSize);
    let bytes;
    if (method === 0) bytes = Buffer.from(raw);
    else if (method === 8) bytes = inflateRawSync(raw, { maxOutputLength: Math.max(size, 1) });
    else throw new Error(`zip entry "${name}" uses unsupported compression ${method}`);
    if (bytes.length !== size) throw new Error(`zip entry "${name}" has the wrong size`);
    total = add(out, name, bytes, total);
  }
  return out;
}

/** Entries of an archive, detected by its first bytes. */
export function readArchive(buf) {
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) return readTar(gunzipSync(buf, { maxOutputLength: MAX_TOTAL }));
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) return readZip(buf);
  if (buf.length >= 262 && buf.subarray(257, 262).toString('ascii') === 'ustar') return readTar(buf);
  throw new Error('unsupported archive format (expected .tgz, .tar.gz, .tar or .zip)');
}
