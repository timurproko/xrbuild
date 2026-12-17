import type { FileHandle } from 'node:fs/promises';

const HEADER_LIMIT = 64 * 1024;
const READ_SIZE = 1024 * 1024;

/** Recognize only a complete modern RGBE raster. Any unsupported or malformed row falls back to the ordinary scan. */
export async function radiancePixels(file: FileHandle, offset: number, size: number, signal?: AbortSignal): Promise<{ end: number; header: string } | null> {
  const head = Buffer.alloc(Math.min(size, HEADER_LIMIT));
  const { bytesRead } = await file.read(head, 0, head.length, offset);
  const text = head.toString('latin1', 0, bytesRead);
  const header = /^(?:#\?RADIANCE|#\?RGBE)\r?\n(?:[\x20-\x7e\t]+\r?\n)+\r?\n[ \t]*[+-]([XY])[ \t]+([1-9]\d*)[ \t]+[+-]([XY])[ \t]+([1-9]\d*)[ \t]*\r?\n/.exec(text);
  if (!header || header[1] === header[3]) return null;
  const formats = header[0].match(/^[ \t]*FORMAT[ \t]*=.*$/gm);
  if (formats?.length !== 1 || !/^FORMAT[ \t]*=[ \t]*32-bit_rle_rgbe$/.test(formats[0].trim())) return null;
  const rows = Number(header[2]), width = Number(header[4]), start = header[0].length;
  if (width < 8 || width > 32767 || rows > (size - start) / (4 + 8 * Math.ceil(width / 127))) return null;

  // Each row has a marker, then four independent RLE channels. Jump over literal data and check every packet's extent.
  let base = 0, available = bytesRead, bytes = head, at = start;
  async function refill(position: number): Promise<number> {
    signal?.throwIfAborted();
    if (position >= size) return 0;
    if (bytes === head) bytes = Buffer.allocUnsafe(Math.min(size, READ_SIZE));
    base = position;
    available = (await file.read(bytes, 0, Math.min(bytes.length, size - base), offset + base)).bytesRead;
    return available;
  }
  for (let row = 0; row < rows; row++) {
    if (at + 4 > base + available && await refill(at) < 4) return null;
    if (bytes[at - base] !== 2 || bytes[at - base + 1] !== 2 || bytes.readUInt16BE(at - base + 2) !== width) return null;
    at += 4;
    for (let channel = 0; channel < 4; channel++) {
      let left = width;
      while (left) {
        if (at >= base + available && !await refill(at)) return null;
        const packet = bytes[at++ - base]!, repeat = packet > 128, count = repeat ? packet - 128 : packet;
        if (!count || count > left) return null;
        left -= count;
        at += repeat ? 1 : count;
        if (at > size) return null;
      }
    }
  }
  return { end: at, header: header[0] };
}
