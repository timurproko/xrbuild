// Reads a recorded clip back through the display host's own decoder, which the Recorder check has no other way to do: the host's
// one-shot eye export decodes every picture and reports their times and the exported eye's average colour (docs/pc-checks.md).
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const FRAME_MS = 1000 / 30;

/** Runs the host's export on `bytes` for one eye and returns what it decoded, or `{ error }`; `prefix` comes before the host's own arguments. */
export async function probeClip(hostExe, bytes, eye, prefix = []) {
  const folder = await mkdtemp(path.join(tmpdir(), 'xrb-clip-probe-'));
  try {
    const input = path.join(folder, 'in.mp4');
    await writeFile(input, bytes);
    const stdout = await new Promise(resolve => {
      execFile(hostExe, [...prefix, `--export-eye=${eye}`, `--export-in=${input}`, `--export-out=${path.join(folder, 'out.mp4')}`], { windowsHide: true, timeout: 180_000, maxBuffer: 1 << 22 }, (error, out) => resolve(error && !out ? `@video ${JSON.stringify({ ok: false, reason: error.message })}` : out));
    });
    const line = String(stdout).split(/\r?\n/).reverse().find(entry => entry.startsWith('@video '));
    if (!line) return { error: 'the host printed no answer' };
    const answer = JSON.parse(line.slice(7));
    return answer.ok ? answer : { error: answer.reason || 'the host refused the clip' };
  } finally { await rm(folder, { recursive: true, force: true }); }
}

const near = (a, b, tolerance = 40) => a.every((value, i) => Math.abs(value - b[i]) <= tolerance);

/**
 * Words for what a decode shows against the clip's own length: cadence (the widest gap between decoded pictures), a seek into the
 * middle, and, for a side-by-side clip, the colour of each eye against the photo's matching half. A header-only file, a clip of
 * the wrong eye or a seek that lands nowhere each reads differently here.
 */
export function describeProbe(tag, clip, left, right, photoHalves) {
  const lines = [];
  const kept = clip.durationMs;
  const pictures = left.pictures;
  const cadence = left.widestGapMs <= 2 * FRAME_MS ? 'even' : `uneven, the widest gap is ${left.widestGapMs.toFixed(0)} ms`;
  lines.push(`${tag} decoded: ${pictures} pictures over ${((left.lastMs - left.firstMs) / 1000).toFixed(1)} s of a ${(kept / 1000).toFixed(1)} s clip, cadence ${cadence}${clip.dropped ? `, ${clip.dropped} dropped while recording` : ''}.`);
  const middle = kept / 2;
  lines.push(`${tag} seek: ${left.seekedMs >= 0 ? (Math.abs(left.seekedMs - middle) <= 1000 ? `a seek to the middle showed the picture at ${(left.seekedMs / 1000).toFixed(1)} s` : `a seek to the middle landed at ${(left.seekedMs / 1000).toFixed(1)} s, far from ${(middle / 1000).toFixed(1)} s`) : 'a seek to the middle showed no picture'}.`);
  if (!right) return lines;
  const L = left.first, R = right.first;
  if (near(L, R, 8)) lines.push(`${tag} eyes: the left and right pictures decode to the same colour, so the two eyes were not told apart.`);
  else lines.push(`${tag} eyes: the left and right pictures decode to different colours.`);
  if (photoHalves) {
    const rightWay = near(L, photoHalves.left) && near(R, photoHalves.right), swapped = near(L, photoHalves.right) && near(R, photoHalves.left);
    lines.push(`${tag} eye pixels: ${rightWay ? 'each eye matches the same half of a photo taken just before' : swapped ? 'the eyes are swapped against a photo taken just before' : 'the eyes do not match a photo taken just before (the app may have changed)'}.`);
  }
  return lines;
}
