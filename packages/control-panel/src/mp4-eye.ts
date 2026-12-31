// Exports one eye of a side-by-side stereo MP4 as a standard single-eye MP4 without re-encoding: the stream's own sequence
// parameter set gets a frame-cropping rectangle that keeps one half, and the movie's sizes follow. Every decoder applies the
// crop, so the exported file plays as the one eye and its samples are the recorded ones, bit for bit.
import fs from 'node:fs/promises';
import { children, readTopLevel, type Box } from './mp4.ts';

export type Eye = 'left' | 'right';
export class EyeExportError extends Error {}

class Bits {
  private readonly bits: number[];
  at = 0;
  constructor(bytes: Uint8Array) { this.bits = []; for (const byte of bytes) for (let i = 7; i >= 0; i--) this.bits.push((byte >> i) & 1); }
  get length() { return this.bits.length; }
  u(n: number): number { let v = 0; for (let i = 0; i < n; i++) v = v * 2 + this.take(); return v; }
  ue(): number { let zeros = 0; while (this.take() === 0) { if (++zeros > 32) throw new EyeExportError('The video header is not valid H.264'); } return 2 ** zeros - 1 + this.u(zeros); }
  se(): number { const k = this.ue(); return k % 2 ? (k + 1) / 2 : -k / 2; }
  private take(): number { if (this.at >= this.bits.length) throw new EyeExportError('The video header ended early'); return this.bits[this.at++]; }
  slice(from: number, to: number) { return this.bits.slice(from, to); }
}

const writeUe = (value: number): number[] => {
  const code = value + 1, length = Math.floor(Math.log2(code)) + 1;
  return [...Array(length - 1).fill(0), ...code.toString(2).split('').map(Number)];
};
const unescape = (nal: Uint8Array): Uint8Array => {
  const out: number[] = [];
  for (let i = 0; i < nal.length; i++) { if (i >= 2 && nal[i] === 3 && nal[i - 1] === 0 && nal[i - 2] === 0) continue; out.push(nal[i]); }
  return Uint8Array.from(out);
};
const escape = (rbsp: number[]): number[] => {
  const out: number[] = [];
  let zeros = 0;
  for (const byte of rbsp) { if (zeros >= 2 && byte <= 3) { out.push(3); zeros = 0; } out.push(byte); zeros = byte === 0 ? zeros + 1 : 0; }
  return out;
};

const HIGH = new Set([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135]);

export interface Sps { codedWidth: number; codedHeight: number; unitX: number; unitY: number; crop: [number, number, number, number]; width: number; height: number }

/** Reads the picture size and cropping of a sequence parameter set NAL unit and the bit positions of its cropping fields. */
function parseSps(nal: Uint8Array): { info: Sps; cropFlagAt: number; cropEnd: number; bits: Bits } {
  const bits = new Bits(unescape(nal.subarray(1)));
  const profile = bits.u(8); bits.u(8); bits.u(8); bits.ue();
  let chroma = 1;
  if (HIGH.has(profile)) {
    chroma = bits.ue();
    if (chroma === 3) bits.u(1);
    bits.ue(); bits.ue(); bits.u(1);
    if (bits.u(1)) for (let i = 0; i < (chroma !== 3 ? 8 : 12); i++) if (bits.u(1)) {
      let last = 8, next = 8;
      for (let j = 0; j < (i < 6 ? 16 : 64); j++) { if (next !== 0) { next = (last + bits.se() + 256) % 256; } last = next === 0 ? last : next; }
    }
  }
  bits.ue();
  const pocType = bits.ue();
  if (pocType === 0) bits.ue();
  else if (pocType === 1) { bits.u(1); bits.se(); bits.se(); for (let n = bits.ue(); n > 0; n--) bits.se(); }
  bits.ue(); bits.u(1);
  const widthMbs = bits.ue() + 1, heightUnits = bits.ue() + 1, frameMbsOnly = bits.u(1);
  if (!frameMbsOnly) bits.u(1);
  bits.u(1);
  const cropFlagAt = bits.at, cropping = bits.u(1);
  let crop: [number, number, number, number] = [0, 0, 0, 0];
  if (cropping) crop = [bits.ue(), bits.ue(), bits.ue(), bits.ue()];
  const cropEnd = bits.at;
  const unitX = chroma === 0 || chroma === 3 ? 1 : 2, unitY = (chroma === 1 ? 2 : 1) * (2 - frameMbsOnly);
  const codedWidth = widthMbs * 16, codedHeight = heightUnits * 16 * (2 - frameMbsOnly);
  return { info: { codedWidth, codedHeight, unitX, unitY, crop, width: codedWidth - unitX * (crop[0] + crop[1]), height: codedHeight - unitY * (crop[2] + crop[3]) }, cropFlagAt, cropEnd, bits };
}

/** The SPS NAL unit with its cropping replaced, escaped and byte-aligned, ready for an `avcC` box. */
export function cropSps(nal: Uint8Array, eye: Eye): { nal: Uint8Array; width: number; height: number } {
  const { info, cropFlagAt, cropEnd, bits } = parseSps(nal);
  const half = info.width / 2;
  if (!Number.isInteger(half) || half % info.unitX !== 0) throw new EyeExportError('This video is not an even side-by-side frame');
  const [left, right, top, bottom] = info.crop, shift = half / info.unitX;
  const next = eye === 'left' ? [left, right + shift, top, bottom] : [left + shift, right, top, bottom];
  const all = bits.slice(0, bits.length);
  const tail = all.slice(cropEnd);
  const stop = tail.lastIndexOf(1);
  if (stop < 0) throw new EyeExportError('The video header is not valid H.264');
  const out = [...all.slice(0, cropFlagAt), 1, ...next.flatMap(writeUe), ...tail.slice(0, stop + 1)];
  while (out.length % 8) out.push(0);
  const bytes: number[] = [];
  for (let i = 0; i < out.length; i += 8) bytes.push(parseInt(out.slice(i, i + 8).join(''), 2));
  const header = nal[0];
  return { nal: Uint8Array.from([header, ...escape(bytes)]), width: half, height: info.height };
}

/** Where each box on the way to a path sits in `bytes`, outermost first. */
function descend(bytes: Buffer, root: Box, path: string[]): Box[] {
  const chain = [root];
  for (const type of path) {
    const parent = chain[chain.length - 1];
    const next = children(bytes, parent.start + parent.headerSize, parent.start + parent.size).find(box => box.type === type);
    if (!next) throw new EyeExportError(`The movie has no ${type} box`);
    chain.push(next);
  }
  return chain;
}

/** Writes `output` as the chosen eye of the stereo clip `input`. Returns the exported picture size. */
export async function exportEye(input: string, output: string, eye: Eye): Promise<{ width: number; height: number }> {
  const handle = await fs.open(input, 'r');
  try {
    const { size } = await handle.stat();
    const { boxes } = await readTopLevel(handle, size);
    const moov = boxes.find(box => box.type === 'moov');
    if (!moov || moov.size > 4 * 1024 * 1024) throw new EyeExportError('This is not a fragmented MP4 the recorder wrote');
    const movie = Buffer.alloc(moov.size);
    await handle.read(movie, 0, moov.size, moov.start);
    const root: Box = { type: 'moov', start: 0, size: moov.size, headerSize: 8 };
    const trak = descend(movie, root, ['trak'])[1];
    const stsd = descend(movie, trak, ['mdia', 'minf', 'stbl', 'stsd']).at(-1)!;
    // stsd is a full box with a 4-byte entry count; its entries follow.
    const entry = children(movie, stsd.start + 16, stsd.start + stsd.size)[0];
    if (!entry || entry.type !== 'avc1') throw new EyeExportError('Only H.264 video can be exported');
    // A visual sample entry holds 78 bytes of its own fields before its child boxes.
    const avcC = children(movie, entry.start + 8 + 78, entry.start + entry.size).find(box => box.type === 'avcC');
    if (!avcC) throw new EyeExportError('The movie has no avcC box');
    const config = movie.subarray(avcC.start + 8, avcC.start + avcC.size);
    if ((config[5] & 0x1f) !== 1) throw new EyeExportError('The movie has more than one sequence parameter set');
    const spsLength = config.readUInt16BE(6), sps = config.subarray(8, 8 + spsLength);
    const cropped = cropSps(sps, eye);
    const rest = config.subarray(8 + spsLength);
    const rewritten = Buffer.concat([config.subarray(0, 6), Buffer.from([cropped.nal.length >> 8, cropped.nal.length & 0xff]), Buffer.from(cropped.nal), rest]);
    const delta = rewritten.length - config.length;
    const avcCBox = Buffer.concat([Buffer.alloc(8), rewritten]);
    avcCBox.writeUInt32BE(avcCBox.length, 0); avcCBox.write('avcC', 4, 'latin1');
    const patched = Buffer.concat([movie.subarray(0, avcC.start), avcCBox, movie.subarray(avcC.start + avcC.size)]);
    // Every box that holds the avcC grows by the same amount.
    const chain = [...descend(movie, root, ['trak', 'mdia', 'minf', 'stbl', 'stsd']), entry];
    for (const box of chain) patched.writeUInt32BE(box.size + delta, box.start);
    patched.writeUInt16BE(cropped.width, entry.start + 8 + 24);
    patched.writeUInt16BE(cropped.height, entry.start + 8 + 26);
    const tkhd = descend(movie, trak, ['tkhd'])[1], wide = patched[tkhd.start + 8] === 1;
    patched.writeUInt32BE(cropped.width * 65536, tkhd.start + 8 + (wide ? 88 : 76));
    patched.writeUInt32BE(cropped.height * 65536, tkhd.start + 8 + (wide ? 92 : 80));
    const out = await fs.open(output, 'w');
    try {
      for (const box of boxes) {
        if (box.type === 'moov') { await out.write(patched); continue; }
        // The random-access index names absolute offsets of every fragment; it is optional, and players find fragments without it.
        if (box.type === 'mfra') continue;
        const bytes = Buffer.alloc(box.size);
        await handle.read(bytes, 0, box.size, box.start);
        // A fragment that addresses its samples from the start of the file (base data offset) moves with the movie box.
        if (box.type === 'moof' && delta !== 0) shiftBaseOffset(bytes, delta);
        await out.write(bytes);
      }
    } finally { await out.close(); }
    return { width: cropped.width, height: cropped.height };
  } finally { await handle.close(); }
}

function shiftBaseOffset(moof: Buffer, delta: number): void {
  const traf = children(moof, 8, moof.length).find(box => box.type === 'traf');
  const tfhd = traf && children(moof, traf.start + 8, traf.start + traf.size).find(box => box.type === 'tfhd');
  if (!tfhd || !(moof.readUInt32BE(tfhd.start + 8) & 0x1)) return;
  moof.writeBigUInt64BE(moof.readBigUInt64BE(tfhd.start + 16) + BigInt(delta), tfhd.start + 16);
}
