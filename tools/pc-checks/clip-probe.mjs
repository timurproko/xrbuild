// Reads a recorded clip back with the `ffprobe` and `ffmpeg` shipped beside the display host: when each picture is shown, which picture a seek lands on and the picture's average colour. The Recorder check has no other way to read a clip (docs/pc-checks.md).
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const FRAME_MS = 1000 / 30;

/** The programs shipped beside the display host program, next to the libraries they load. */
export const toolsBeside = hostExe => {
  const folder = path.dirname(hostExe);
  return { ffprobe: path.join(folder, 'ffprobe.exe'), ffmpeg: path.join(folder, 'ffmpeg.exe') };
};

const run = (program, args, encoding = 'utf8') => new Promise((resolve, reject) => {
  execFile(program, args, { windowsHide: true, timeout: 180_000, maxBuffer: 1 << 24, encoding }, (error, out, err) => error ? reject(new Error(String(err).trim().split(/\r?\n/).at(-1) || error.message)) : resolve(out));
});

/**
 * Reads `bytes` (one clip) and returns its codec and size, how many pictures decode, when they are shown, where a seek to the middle lands and
 * the colour of the first picture, or with `halves` of its left and right half at once (`first`, `second`), or `{ error }`.
 */
export async function probeClip(tools, bytes, { halves } = {}) {
  const folder = await mkdtemp(path.join(tmpdir(), 'xrb-clip-probe-'));
  try {
    const input = path.join(folder, 'in.mp4');
    await writeFile(input, bytes);
    // Decoded pictures and the times they are shown at, not the packets a header lists: a clip that cannot be decoded reads as holding none.
    const times = (await run(tools.ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=pts_time', '-of', 'csv=p=0', input]))
      .split(/\r?\n/).filter(Boolean).map(line => Number(line.split(',')[0]) * 1000).filter(Number.isFinite).sort((a, b) => a - b);
    if (!times.length) return { error: 'the clip holds no picture' };
    const [codec, width, height] = (await run(tools.ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height', '-of', 'csv=p=0', input])).trim().split(',');
    const gaps = times.slice(1).map((time, i) => time - times[i]);
    const middle = (times.at(-1) + FRAME_MS) / 2 / 1000;
    const landed = (await run(tools.ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-read_intervals', `${middle}%+#1`, '-show_entries', 'frame=pts_time', '-of', 'csv=p=0', input])).split(/\r?\n/).find(Boolean);
    // The two halves' colours come from one decode: each is cropped and averaged to a pixel, and the pixels are laid side by side.
    const filter = halves ? 'split[a][b];[a]crop=iw/2:ih:0:0,scale=1:1:flags=area[l];[b]crop=iw/2:ih:iw/2:0,scale=1:1:flags=area[r];[l][r]hstack' : 'scale=1:1:flags=area';
    const colour = await run(tools.ffmpeg, ['-v', 'error', '-i', input, '-frames:v', '1', '-filter_complex', filter, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], 'buffer');
    if (colour.length < (halves ? 6 : 3)) return { error: 'the first picture could not be read' };
    return { codec, width: Number(width), height: Number(height), pictures: times.length, firstMs: times[0], lastMs: times.at(-1), widestGapMs: gaps.length ? Math.max(...gaps) : 0, seekedMs: landed === undefined ? -1 : Number(landed.split(',')[0]) * 1000, first: [...colour.subarray(0, 3)], second: halves ? [...colour.subarray(3, 6)] : null };
  } catch (error) { return { error: error.message }; } finally { await rm(folder, { recursive: true, force: true }); }
}

const near = (a, b, tolerance = 40) => a.every((value, i) => Math.abs(value - b[i]) <= tolerance);

/**
 * Words for what a decode shows against the clip's own length: cadence (the widest gap between decoded pictures), a seek into the
 * middle, and, for a side-by-side clip, the colour of each eye against the photo's matching half. A header-only file, a clip of
 * the wrong eye or a seek that lands nowhere each reads differently here.
 */
export function describeProbe(tag, clip, source, left, right, photoHalves, faults = []) {
  const lines = [];
  const kept = clip.durationMs;
  const cadence = source.pictures < 2 ? 'NOT PROVEN, one picture has no gap to measure' : source.widestGapMs <= 2 * FRAME_MS ? 'even' : `uneven, the widest gap is ${source.widestGapMs.toFixed(0)} ms`;
  lines.push(`${tag} decoded: the stored clip's ${source.pictures} pictures over ${((source.lastMs - source.firstMs) / 1000).toFixed(1)} s of a ${(kept / 1000).toFixed(1)} s clip, cadence ${cadence}${clip.dropped ? `, ${clip.dropped} dropped while recording` : ''}.`);
  const middle = kept / 2;
  const seek = (who, probe) => `${tag} ${who} seek: ${probe.seekedMs >= 0 ? (Math.abs(probe.seekedMs - middle) <= 1000 ? `a seek to the middle showed the picture at ${(probe.seekedMs / 1000).toFixed(1)} s` : `a seek to the middle landed at ${(probe.seekedMs / 1000).toFixed(1)} s, far from ${(middle / 1000).toFixed(1)} s`) : 'a seek to the middle showed no picture'}.`;
  lines.push(seek('stored clip', source));
  if (!right) return lines;
  lines.push(seek('left file', left), seek('right file', right));
  const L = left.first, R = right.first;
  if (near(L, R, 8)) lines.push(`${tag} eyes: the left and right pictures decode to the same colour, so the two eyes were not told apart.`);
  else lines.push(`${tag} eyes: the left and right pictures decode to different colours.`);
  if (!photoHalves) lines.push(`${tag} eye pixels: NOT PROVEN, not compared with a photo (none could be taken), so only the stored clip's own halves were read.`);
  if (photoHalves && (near(L, R, 8) || near(photoHalves.left, photoHalves.right, 8))) lines.push(`${tag} eye pixels: NOT PROVEN, the two eyes are one colour, so a match with the photo cannot tell which eye is which.`);
  else if (photoHalves) {
    const rightWay = near(L, photoHalves.left) && near(R, photoHalves.right), swapped = near(L, photoHalves.right) && near(R, photoHalves.left);
    if (swapped && !rightWay) faults.push(`${tag}: the eyes are swapped against a photo taken just before.`);
    if (rightWay && swapped) lines.push(`${tag} eye pixels: NOT PROVEN, each eye is within tolerance of both halves of the photo, so the match cannot tell the right way round from swapped.`);
    else lines.push(`${tag} eye pixels: ${rightWay ? 'each eye matches the same half of a photo taken just before' : swapped ? 'the eyes are swapped against a photo taken just before' : 'the eyes do not match a photo taken just before (the app may have changed)'}.`);
  }
  return lines;
}

/**
 * What the stored clip itself shows against what was asked and what each eye's saved file shows against it: the codec of the format
 * chosen, every decoded picture of a clip made at the recording's frame rate (a count short of it is the recording's own drops),
 * and, for a side-by-side clip, each saved eye being exactly half the width at the full height and the colour of the stored clip's
 * matching half.
 */
export function describeSource(tag, expected, source, eyes, faults = []) {
  const lines = [];
  const codec = { h264: 'h264', hevc: 'hevc', av1: 'av1' }[expected.format] ?? expected.format;
  if (source.codec !== codec) faults.push(`${tag}: stored as ${source.codec}, not the ${codec} that was asked for.`);
  lines.push(`${tag} source: ${source.codec === codec ? `stored as ${source.codec}` : `stored as ${source.codec}, not the ${codec} that was asked for`}, ${source.width}x${source.height}, ${source.pictures} pictures decode${expected.dropped ? `; ${expected.dropped} were dropped while recording` : ' with none dropped'}.`);
  if (!eyes) return lines;
  for (const [name, eye] of [['left', eyes.left], ['right', eyes.right]]) {
    const indistinct = near(source.first, source.second, 12);
    const half = source[name === 'left' ? 'first' : 'second'];
    if (eye.codec !== source.codec || eye.width !== source.width / 2 || eye.height !== source.height) faults.push(`${tag} ${name} file: not the stored clip's codec at half its width.`);
    else if (!indistinct && !(near(eye.first, source.first, 12) && near(eye.first, source.second, 12)) && !near(eye.first, half, 12)) faults.push(`${tag} ${name} file: its colour is not the ${name} half of the stored clip.`);
    lines.push(`${tag} ${name} file: ${eye.codec === source.codec ? eye.codec : `${eye.codec}, not the stored clip's ${source.codec}`}, ${eye.width === source.width / 2 && eye.height === source.height ? `half the width, ${eye.width}x${eye.height}` : `${eye.width}x${eye.height}, not half of ${source.width}x${source.height}`}; ${indistinct ? `colour NOT PROVEN, the stored clip's two halves are one colour, so this file's colour cannot say which half it is` : near(eye.first, source.first, 12) && near(eye.first, source.second, 12) ? `colour NOT PROVEN, it is within tolerance of both halves of the stored clip, so it cannot say which half it is` : near(eye.first, source[name === 'left' ? 'first' : 'second'], 12) ? `its colour is the ${name} half of the stored clip` : `its colour is not the ${name} half of the stored clip`}.`);
  }
  return lines;
}
