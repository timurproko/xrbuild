// Intent (Quest stereo photos): the Recorder check can tell a photo of two distinct eyes from one view drawn twice, and
// says how much of each eye the app left transparent.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { readEyeHalves, readEyeMarkers } from './eye-halves.mjs';

const crc = bytes => { let c, table = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } let v = 0xffffffff; for (const b of bytes) v = table[(v ^ b) & 255] ^ (v >>> 8); return (v ^ 0xffffffff) >>> 0; };
const chunk = (type, body) => { const out = Buffer.alloc(12 + body.length); out.writeUInt32BE(body.length, 0); out.write(type, 4, 'latin1'); body.copy(out, 8); out.writeUInt32BE(crc(out.subarray(4, 8 + body.length)), 8 + body.length); return out; };
/** An RGBA PNG whose pixel at (x, y) is `pixel(x, y)`, with a Sub-filtered first row and None on the rest, as real encoders mix them. */
const png = (width, height, pixel) => {
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 4); row[0] = y === 0 ? 1 : 0;
    for (let x = 0; x < width; x++) { const px = pixel(x, y); for (let c = 0; c < 4; c++) row[1 + x * 4 + c] = y === 0 && x > 0 ? (px[c] - pixel(x - 1, y)[c]) & 255 : px[c]; }
    rows.push(row);
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
};

test('two eyes that see a marker at different places differ, and the transparent share of each half is read', () => {
  // A 4x2 eye pair: a red marker at x=1 in the left eye and x=0 in the right eye, nothing else drawn.
  const photo = png(8, 2, (x, y) => (x === 1 && y === 0) || (x === 4 && y === 0) ? [220, 0, 0, 255] : [0, 0, 0, 0]);
  const read = readEyeHalves(photo);
  assert.deepEqual([read.eyeWidth, read.eyeHeight, read.differing, read.transparentLeft, read.transparentRight], [4, 2, 2 / 8, 7 / 8, 7 / 8]);
});

test('one view drawn twice reads as no difference between the eyes', () => {
  const photo = png(8, 2, x => (x % 4 === 2 ? [10, 200, 30, 255] : [0, 0, 0, 255]));
  assert.equal(readEyeHalves(photo).differing, 0);
});

// Intent (captain, XR2-980): the eye test says whether each eye drew only its own marker.
test('a magenta box only in the left half and a cyan box only in the right half is a real left and right route', () => {
  const photo = png(8, 2, (x, y) => y === 0 && x === 1 ? [255, 0, 255, 255] : y === 0 && x === 6 ? [0, 255, 255, 255] : [20, 20, 20, 255]);
  const read = readEyeMarkers(photo);
  assert.deepEqual([read.magentaLeft, read.cyanRight, read.cyanLeft, read.magentaRight], [1, 1, 0, 0]);
  assert.match(read.verdict, /only in the left eye/);
});

test('the same box drawn in both halves, or no box, is not called a left and right route', () => {
  const both = readEyeMarkers(png(8, 2, (x, y) => y === 0 && (x === 1 || x === 5) ? [255, 0, 255, 255] : [20, 20, 20, 255]));
  assert.match(both.verdict, /wrong eye or only one box/);
  assert.match(readEyeMarkers(png(8, 2, () => [20, 20, 20, 255])).verdict, /neither box was visible/);
});
