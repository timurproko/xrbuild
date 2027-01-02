// The Debug Tests route that runs the Quest video probe (headset-video-probe.ts) over the selected run's own adb link.
// It is not a product capture route: the Recorder never calls it.
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from './http.ts';
import type { AdbRun } from './headset-adb.ts';
import { clipFrame, decodeClip, probeClip, probeVideo, type ProbedFile, type VideoProbe } from './headset-video-probe.ts';

export interface VideoProbeLink { adb: AdbRun | null; serial: string }
export interface VideoProbePort {
  /** The Quest the running app was started on, with its link; null before a headset run has one. */
  link(): VideoProbeLink | null;
  /** A fresh private folder in the running test's own result for the clips and pictures; refuses a call no Debug test owns. */
  media(label: string): Promise<string>;
  /** The folder of the verified published display host, which holds ffmpeg.exe and ffprobe.exe; null when it is not built. */
  tools(): Promise<string | null>;
  /** Ends when the owning test, its run or the request ends. */
  signal?: AbortSignal;
  /** The owning test's cleanup cutoff, once it has one. */
  cutoff?: () => AbortSignal | undefined;
}
export interface VideoProbeAnswer extends VideoProbe { connection: 'cable' | 'wifi'; tools: boolean; /** Where the copies are, relative to the test's result. */ folder: string; files: ProbedFile[] }

const exists = (file: string) => fs.stat(file).then(stats => stats.isFile(), () => false);

export async function runVideoProbe(port: VideoProbePort, body: unknown): Promise<VideoProbeAnswer> {
  const { connection, afterMs, label } = (body ?? {}) as Record<string, unknown>;
  if (connection !== 'cable' && connection !== 'wifi') throw new HttpError(400, 'Choose cable or Wi-Fi');
  if (typeof afterMs !== 'number' || !Number.isInteger(afterMs) || afterMs < 500 || afterMs > 30_000) throw new HttpError(400, 'The recording length is not valid');
  if (typeof label !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(label)) throw new HttpError(400, 'Name the clip with letters, digits and dashes');
  const quest = port.link();
  if (!quest?.adb) throw new HttpError(409, 'Start the app on the Quest first: the probe uses that run\'s link');
  const serial = quest.serial;
  if ((serial.includes(':') ? 'wifi' : 'cable') !== connection) throw new HttpError(409, `The run is not on the ${connection === 'wifi' ? 'Wi-Fi' : 'cable'} link`);
  const directory = await port.media(label);
  const result = await probeVideo({ run: quest.adb, serial, directory, afterMs, ...(port.signal ? { signal: port.signal } : {}), ...(port.cutoff ? { cutoff: port.cutoff } : {}) });
  // Playback is what the shipped FFmpeg decodes; a header alone is never credited as playing.
  const copied = result.files.some(file => file.path);
  const folder = copied && !port.signal?.aborted ? await port.tools() : null, ffmpeg = folder && path.join(folder, 'ffmpeg.exe'), ffprobe = folder && path.join(folder, 'ffprobe.exe');
  const tools = !!ffmpeg && !!ffprobe && await exists(ffmpeg) && await exists(ffprobe);
  const signal = port.signal;
  for (const file of result.files) {
    if (!file.path) continue;
    if (!tools) { file.clip = { playback: 'unverified', problem: port.signal?.aborted ? 'the test ended before the clip was read' : 'no FFmpeg or FFprobe beside the display host' }; continue; }
    // A tool that did not finish (cancelled, timed out, could not start) leaves the clip unverified, never broken.
    const read = await probeClip(ffprobe!, file.path, signal), decoded = read === 'unavailable' ? { ok: false, unavailable: true, problem: 'FFprobe did not finish (cancelled, timed out or could not start)' } : read ? await decodeClip(ffmpeg!, file.path, signal) : { ok: false, problem: 'FFprobe could not read the file' };
    file.clip = { ...(read === 'unavailable' ? {} : read), playback: decoded.ok ? 'decoded' : decoded.unavailable ? 'unverified' : 'failed', ...(decoded.ok ? {} : { problem: decoded.problem }) };
    if (!decoded.ok || read === 'unavailable' || !read) continue;
    file.frame = await clipFrame(ffmpeg!, file.path, read.durationMs ? Math.min(1, read.durationMs / 2000) : 0, signal) ?? undefined;
    if (file.frame && !await fs.stat(file.frame).then(stats => stats.size > 0, () => false)) file.frame = undefined;
    if (!file.frame) file.frameProblem = 'FFmpeg decoded the clip but saved no frame';
  }
  return { ...result, connection, tools, folder: `media/${label}` };
}
