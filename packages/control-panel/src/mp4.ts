// What the panel reads of a recorded MP4 without decoding it: its top-level boxes, its fragments and their length. The host
// writes a fragmented MP4 (`moov`, then `moof` + `mdat` pairs), so a file that was cut short still holds every fragment that
// was finished, and `recoverFragments` keeps exactly those.
import fs from 'node:fs/promises';

/** Reads exactly `length` bytes at `position`; a short read is an error, never zeros read as boxes. */
async function readExact(handle: fs.FileHandle, buffer: Buffer, length: number, position: number): Promise<void> {
  const { bytesRead } = await handle.read(buffer, 0, length, position);
  if (bytesRead !== length) throw new Error('The video file ended while it was being read');
}

export interface Box { type: string; start: number; size: number; headerSize: number }

/** The top-level boxes of the file that are fully on disk, in order; reading stops at the first one that is cut short. */
export async function readTopLevel(handle: fs.FileHandle, fileSize: number): Promise<{ boxes: Box[]; validEnd: number }> {
  const boxes: Box[] = [];
  const head = Buffer.alloc(16);
  let at = 0;
  while (at + 8 <= fileSize) {
    await readExact(handle, head, Math.min(16, fileSize - at), at);
    let size = head.readUInt32BE(0), headerSize = 8;
    const type = head.toString('latin1', 4, 8);
    if (size === 1 && at + 16 > fileSize) break;
    if (size === 1) { size = Number(head.readBigUInt64BE(8)); headerSize = 16; }
    else if (size === 0) size = fileSize - at;
    if (size < headerSize || at + size > fileSize) break;
    boxes.push({ type, start: at, size, headerSize });
    at += size;
  }
  return { boxes, validEnd: at };
}

/** The children of a box held in `bytes`, one level down. */
export function children(bytes: Buffer, from: number, to: number): Box[] {
  const found: Box[] = [];
  let at = from;
  while (at + 8 <= to) {
    const size = bytes.readUInt32BE(at);
    if (size < 8 || at + size > to) break;
    found.push({ type: bytes.toString('latin1', at + 4, at + 8), start: at, size, headerSize: 8 });
    at += size;
  }
  return found;
}

const find = (bytes: Buffer, parent: Box, type: string) => children(bytes, parent.start + parent.headerSize, parent.start + parent.size).find(box => box.type === type);

/** `trailing`: the top-level boxes after the last whole fragment; a `moof` there, or bytes past `validEnd`, is footage cut short. */
export interface Fragments { timescale: number; fragments: number; durationMs: number; width: number; height: number; keepBytes: number; indexEnd: number; validEnd: number; trailing: string[];
  /** Proven to hold no media: only a header and no fragment, no `mdat`, and nothing unread. A file with other bytes is not empty, whatever this panel can play of it. */
  empty: boolean }

/**
 * Reads the movie header's time scale and size, then reads the end of the timeline (the later of the summed sample durations and the last fragment's start plus its length) over every complete `moof` + `mdat` pair.
 * `keepBytes` is where the last whole fragment ends; `indexEnd` also keeps a whole seek index after it.
 */
export async function inspectFragments(file: string): Promise<Fragments | null> {
  const handle = await fs.open(file, 'r');
  try {
    const { size } = await handle.stat();
    const { boxes } = await readTopLevel(handle, size);
    const moov = boxes.find(box => box.type === 'moov');
    // No `moov` and nothing after the leading boxes is an empty clip; anything else this cannot read is reported, so unread bytes are never taken for none.
    if (!moov) {
      if (boxes.every(box => box.type === 'ftyp') && (boxes.length ? boxes[boxes.length - 1].start + boxes[boxes.length - 1].size : 0) === size) return null;
      throw new Error('The video has no movie header');
    }
    if (moov.size > 4 * 1024 * 1024) throw new Error('The video header is larger than this panel reads');
    const movie = Buffer.alloc(moov.size);
    await readExact(handle, movie, moov.size, moov.start);
    const trak = find(movie, { ...moov, start: 0 }, 'trak');
    const mdia = trak && find(movie, trak, 'mdia'), mdhd = mdia && find(movie, mdia, 'mdhd'), tkhd = trak && find(movie, trak, 'tkhd');
    if (!mdhd || !tkhd) throw new Error('The video header is not one this panel reads');
    const timescale = movie.readUInt32BE(mdhd.start + 8 + (movie[mdhd.start + 8] === 1 ? 20 : 12));
    const wide = movie[tkhd.start + 8] === 1;
    const width = movie.readUInt32BE(tkhd.start + 8 + (wide ? 88 : 76)) / 65536, height = movie.readUInt32BE(tkhd.start + 8 + (wide ? 92 : 80)) / 65536;
    const mvex = find(movie, { ...moov, start: 0 }, 'mvex'), trex = mvex && find(movie, mvex, 'trex');
    const trexDuration = trex ? movie.readUInt32BE(trex.start + 8 + 12) : 0;
    let ticks = 0, timelineEnd = 0, fragments = 0, keepBytes = moov.start + moov.size;
    for (let i = 0; i < boxes.length - 1; i++) {
      const moof = boxes[i], data = boxes[i + 1];
      if (moof.type !== 'moof' || data.type !== 'mdat') continue;
      if (moof.size > 1024 * 1024) throw new Error('A video fragment header is larger than this panel reads');
      const bytes = Buffer.alloc(moof.size);
      await readExact(handle, bytes, moof.size, moof.start);
      const traf = find(bytes, { ...moof, start: 0 }, 'traf');
      if (!traf) throw new Error('A video fragment has no track data');
      const tfhd = find(bytes, traf, 'tfhd'), trun = find(bytes, traf, 'trun');
      if (!trun) throw new Error('A video fragment has no sample table');
      let defaultDuration = trexDuration;
      if (tfhd) {
        const flags = bytes.readUInt32BE(tfhd.start + 8) & 0xffffff;
        let p = tfhd.start + 16;
        if (flags & 0x1) p += 8;
        if (flags & 0x2) p += 4;
        if (flags & 0x8) defaultDuration = bytes.readUInt32BE(p);
      }
      const flags = bytes.readUInt32BE(trun.start + 8) & 0xffffff, count = bytes.readUInt32BE(trun.start + 12);
      let p = trun.start + 16;
      if (flags & 0x1) p += 4;
      if (flags & 0x4) p += 4;
      const per = ((flags & 0x100) ? 4 : 0) + ((flags & 0x200) ? 4 : 0) + ((flags & 0x400) ? 4 : 0) + ((flags & 0x800) ? 4 : 0);
      let fragmentTicks = 0;
      if (flags & 0x100) for (let n = 0; n < count; n++) fragmentTicks += bytes.readUInt32BE(p + n * per);
      else fragmentTicks = count * defaultDuration;
      ticks += fragmentTicks;
      // A page that did not change leaves a gap between two samples; the fragment's own start time keeps it in the clip.
      const tfdt = find(bytes, traf, 'tfdt');
      if (tfdt) timelineEnd = Math.max(timelineEnd, Number(bytes[tfdt.start + 8] === 1 ? bytes.readBigUInt64BE(tfdt.start + 12) : BigInt(bytes.readUInt32BE(tfdt.start + 12))) + fragmentTicks);
      fragments++;
      keepBytes = data.start + data.size;
    }
    const trailing = boxes.filter(box => box.start >= keepBytes).map(box => box.type);
    // A whole seek index (`mfra`) written after the last fragment stays when a stray fragment header follows it.
    let indexEnd = keepBytes;
    for (const box of boxes.filter(item => item.start >= keepBytes)) { if (box.type !== 'mfra' && box.type !== 'free' && box.type !== 'skip') break; indexEnd = box.start + box.size; }
    const validEnd = size === 0 ? 0 : boxes.length ? boxes[boxes.length - 1].start + boxes[boxes.length - 1].size : 0;
    const empty = fragments === 0 && validEnd === size && boxes.every(box => ['ftyp', 'styp', 'moov', 'free', 'skip', 'mfra'].includes(box.type));
    return { timescale, fragments, durationMs: timescale ? Math.max(ticks, timelineEnd) * 1000 / timescale : 0, width, height, keepBytes, indexEnd, validEnd, trailing, empty };
  } finally { await handle.close(); }
}

/**
 * Drops what cannot play after the last whole fragment: an unfinished fragment, or bytes that are not a box. Seek data after the
 * last fragment (`mfra`) that is itself whole stays. Null only when the file is proven to hold no media; a file with media this
 * panel cannot read, or that cannot be read at all, throws and is kept as it is.
 */
export async function recoverFragments(file: string): Promise<Fragments | null> {
  const found = await inspectFragments(file);
  if (!found) return null;
  if (found.fragments === 0) {
    if (found.empty) return null;
    throw new Error('The video holds media this panel cannot read');
  }
  const { size } = await fs.stat(file);
  const unfinished = found.trailing.some(type => type === 'moof' || type === 'mdat');
  if (unfinished) await fs.truncate(file, found.indexEnd);
  else if (found.validEnd < size) await fs.truncate(file, found.validEnd);
  return found;
}
