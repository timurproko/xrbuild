// Reads a side-by-side headset photo back for the Recorder check: how far the two halves differ (two real eyes see the scene
// from points apart, so identical halves mean one view was drawn twice) and how much of each half is transparent (the room's
// passthrough is left out of an app-scene photo, so an MR photo is mostly transparent where the app draws nothing).
import { inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** An 8-bit, non-interlaced RGB or RGBA PNG as RGBA rows; throws on any other PNG. */
export function decodePng(bytes) {
  if (!SIGNATURE.equals(bytes.subarray(0, 8))) throw new Error('not a PNG');
  let at = 8, header = null;
  const data = [];
  while (at + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(at), type = bytes.toString('latin1', at + 4, at + 8), body = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') header = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12] };
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (!header || header.depth !== 8 || ![2, 6].includes(header.color) || header.interlace) throw new Error('only 8-bit RGB or RGBA PNGs are read');
  const { width, height } = header, channels = header.color === 6 ? 4 : 3, stride = width * channels;
  const raw = inflateSync(Buffer.concat(data)), out = Buffer.alloc(width * height * 4, 255);
  const line = Buffer.alloc(stride), previous = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], source = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? line[x - channels] : 0, up = previous[x], upLeft = x >= channels ? previous[x - channels] : 0;
      const predictor = filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1
        : filter === 4 ? (() => { const p = left + up - upLeft, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - upLeft); return a <= b && a <= c ? left : b <= c ? up : upLeft; })() : 0;
      line[x] = (source[x] + predictor) & 255;
    }
    for (let x = 0; x < width; x++) for (let c = 0; c < channels; c++) out[(y * width + x) * 4 + c] = line[x * channels + c];
    line.copy(previous);
  }
  return { width, height, rgba: out };
}

/** Share of pixels where the left and right halves differ by more than `tolerance` in a channel, and each half's transparent share. */
export function readEyeHalves(bytes, tolerance = 8) {
  const { width, height, rgba } = decodePng(bytes), half = Math.floor(width / 2);
  let differing = 0, clearLeft = 0, clearRight = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < half; x++) {
    const l = (y * width + x) * 4, r = (y * width + half + x) * 4;
    if (Math.abs(rgba[l] - rgba[r]) > tolerance || Math.abs(rgba[l + 1] - rgba[r + 1]) > tolerance || Math.abs(rgba[l + 2] - rgba[r + 2]) > tolerance || Math.abs(rgba[l + 3] - rgba[r + 3]) > tolerance) differing++;
    if (rgba[l + 3] === 0) clearLeft++;
    if (rgba[r + 3] === 0) clearRight++;
  }
  const pixels = half * height;
  return { eyeWidth: half, eyeHeight: height, differing: differing / pixels, transparentLeft: clearLeft / pixels, transparentRight: clearRight / pixels };
}
