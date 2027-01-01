// Reads a recorded clip back with the `ffprobe` shipped beside the display host (`ffmpeg` ships with it but this probe does not run it): when each picture is shown and which picture a seek lands on. The Recorder check has no other way to read a clip (docs/pc-checks.md).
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

const run = (program, args, timeout) => new Promise((resolve, reject) => {
  execFile(program, args, { windowsHide: true, timeout, maxBuffer: 1 << 24, encoding: 'utf8' }, (error, out, err) => error ? reject(Object.assign(new Error(String(err).trim().split(/\r?\n/).at(-1) || error.message), { unavailable: error.code === 'ENOENT' || error.killed === true || !!error.signal || (typeof error.code === 'number' && (error.code < 0 || error.code > 255)) })) : resolve(out));
});

/**
 * Reads `bytes` (one clip) and returns its codec and size, how many pictures decode, when they are shown and where a seek to the middle lands, or `{ error }`.
 */
export async function probeClip(tools, bytes, timeoutMs = 60_000) {
  const until = Date.now() + timeoutMs, left = () => Math.max(1000, until - Date.now());  // one limit for the three reads
  let folder = null;
  try {
    folder = await mkdtemp(path.join(tmpdir(), 'xrb-clip-probe-'));
    const input = path.join(folder, 'in.mp4');
    await writeFile(input, bytes);
    // Decoded pictures and the times they are shown at, not the packets a header lists: a clip that cannot be decoded reads as holding none.
    const times = (await run(tools.ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=pts_time', '-of', 'csv=p=0', input], left()))
      .split(/\r?\n/).filter(Boolean).map(line => Number(line.split(',')[0]) * 1000).filter(Number.isFinite).sort((a, b) => a - b);
    if (!times.length) return { error: 'the clip holds no picture' };
    const [codec, width, height] = (await run(tools.ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height', '-of', 'csv=p=0', input], left())).trim().split(',');
    const gaps = times.slice(1).map((time, i) => time - times[i]);
    const middle = (times.at(-1) + FRAME_MS) / 2 / 1000;
    const landed = (await run(tools.ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-read_intervals', `${middle}%+#1`, '-show_entries', 'frame=pts_time', '-of', 'csv=p=0', input], left())).split(/\r?\n/).find(Boolean);
    return { codec, width: Number(width), height: Number(height), pictures: times.length, firstMs: times[0], lastMs: times.at(-1), widestGapMs: gaps.length ? Math.max(...gaps) : 0, seekedMs: landed === undefined ? -1 : Number(landed.split(',')[0]) * 1000 };
  } catch (error) { return { error: error.message, unavailable: error.unavailable === true || !error.message || /^E[A-Z]+:/.test(error.message) }; } finally { if (folder) await rm(folder, { recursive: true, force: true }).catch(() => {}); }
}

/**
 * Words for what a decode shows against the clip's own length: cadence (the widest gap between decoded pictures) and a seek into the
 * middle. Which eye a 3D run's clip holds is not read here: no known left and right picture is recorded, so the check leaves it unproven.
 */
export function describeProbe(tag, clip, source, faults = [], missing = []) {
  const lines = [];
  const kept = clip.durationMs;
  const cadence = source.pictures < 2 ? 'NOT PROVEN, one picture has no gap to measure' : source.widestGapMs <= 2 * FRAME_MS ? 'even' : `uneven, the widest gap is ${source.widestGapMs.toFixed(0)} ms`;
  if (source.pictures < 2) missing.push(`${tag}: one decoded picture has no cadence to measure.`);
  lines.push(`${tag} decoded: the stored clip's ${source.pictures} pictures over ${((source.lastMs - source.firstMs) / 1000).toFixed(1)} s of a ${(kept / 1000).toFixed(1)} s clip, cadence ${cadence}${clip.dropped ? `, ${clip.dropped} dropped while recording` : ''}.`);
  const middle = kept / 2;
  if (!Number.isFinite(source.seekedMs) || source.seekedMs < 0 || Math.abs(source.seekedMs - middle) > 1000) faults.push(`${tag}: a seek to the middle ${!(source.seekedMs >= 0) ? 'showed no picture' : 'landed far from the middle'}.`);
  lines.push(`${tag} seek: ${source.seekedMs >= 0 ? (Math.abs(source.seekedMs - middle) <= 1000 ? `a seek to the middle showed the picture at ${(source.seekedMs / 1000).toFixed(1)} s` : `a seek to the middle landed at ${(source.seekedMs / 1000).toFixed(1)} s, far from ${(middle / 1000).toFixed(1)} s`) : 'a seek to the middle showed no picture'}.`);
  return lines;
}

/** The coded size of a picture: each side rounded down to even, scaled once into the format's limit (H.264 4096x2304, others 8192x4320), as the recorder does. */
export function codedFor(width, height, format) {
  let w = Math.floor(width / 2) * 2, h = Math.floor(height / 2) * 2;
  const limit = format === 'h264' ? { width: 4096, height: 2304 } : { width: 8192, height: 4320 };
  if (w > limit.width || h > limit.height) {
    const scale = Math.min(limit.width / w, limit.height / h);
    w = Math.floor(Math.floor(w * scale) / 2) * 2; h = Math.floor(Math.floor(h * scale) / 2) * 2;
  }
  return { width: w, height: h };
}

/**
 * What the stored clip itself shows against what was asked: the codec of the format chosen, the coded size against the display's
 * picture (one eye of a 3D display, never both side by side), and every decoded picture of a clip made at the recording's frame
 * rate (a count short of it is the recording's own drops).
 */
export function describeSource(tag, expected, source, faults = []) {
  const codec = { h264: 'h264', hevc: 'hevc', av1: 'av1' }[expected.format] ?? expected.format;
  if (source.codec !== codec) faults.push(`${tag}: stored as ${source.codec}, not the ${codec} that was asked for.`);
  const compared = expected.width !== undefined;
  const want = compared ? codedFor(expected.width, expected.height, expected.format) : null;
  const sized = !compared || (source.width === want.width && source.height === want.height);
  if (!sized) faults.push(`${tag}: coded ${source.width}x${source.height}, not the display's ${want.width}x${want.height}.`);
  return [`${tag} source: ${source.codec === codec ? `stored as ${source.codec}` : `stored as ${source.codec}, not the ${codec} that was asked for`}, coded ${source.width}x${source.height}${!compared ? ', not compared with the display, which did not hold its size' : sized ? ", the display's own picture size" : `, not the display's ${want.width}x${want.height}`}, ${source.pictures} pictures decode${expected.dropped ? `; ${expected.dropped} were dropped while recording` : ' with none dropped'}.`];
}
