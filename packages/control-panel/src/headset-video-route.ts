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
  /** Ends when the owning test or its run ends. */
  signal?: AbortSignal;
}
export interface VideoProbeAnswer extends VideoProbe { connection: 'cable' | 'wifi'; tools: boolean; files: ProbedFile[] }

const whole = (value: unknown, low: number, high: number) => typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high;
const exists = (file: string) => fs.stat(file).then(stats => stats.isFile(), () => false);

export async function runVideoProbe(port: VideoProbePort, body: unknown): Promise<VideoProbeAnswer> {
  const { connection, end, afterMs, loss, label, budgetMs } = (body ?? {}) as Record<string, unknown>;
  if (connection !== 'cable' && connection !== 'wifi') throw new HttpError(400, 'Choose cable or Wi-Fi');
  if (end !== 'stop' && end !== 'cap') throw new HttpError(400, 'Choose how the clip ends');
  if (!whole(afterMs, 500, 400_000)) throw new HttpError(400, 'The recording length is not valid');
  if (!whole(budgetMs, 10_000, 300_000)) throw new HttpError(400, 'The time budget is not valid');
  if (typeof label !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(label)) throw new HttpError(400, 'Name the clip with letters, digits and dashes');
  const quest = port.link();
  if (!quest?.adb) throw new HttpError(409, 'Start the app on the Quest first: the probe uses that run\'s link');
  const adb = quest.adb, serial = quest.serial;
  if ((serial.includes(':') ? 'wifi' : 'cable') !== connection) throw new HttpError(409, `The run is not on the ${connection === 'wifi' ? 'Wi-Fi' : 'cable'} link`);
  if (loss === true && connection !== 'wifi') throw new HttpError(400, 'Only the Wi-Fi link can be dropped without a person');
  const directory = await port.media(label);
  const result = await probeVideo({ run: adb, serial, directory, end: end === 'cap' ? { kind: 'cap', waitMs: afterMs as number } : { kind: 'stop', afterMs: afterMs as number },
    budgetMs: budgetMs as number, ...(port.signal ? { signal: port.signal } : {}),
    ...(loss === true ? { loss: { afterMs: 4000, waitMs: 30_000,
      // adb's own disconnect of this PC's link; nothing on the headset changes.
      drop: async () => { await adb(['disconnect', serial], { timeoutMs: 8000 }); },
      down: async () => !(await adb(['devices'], { timeoutMs: 8000 })).stdout.split(/\r?\n/).some(line => line.startsWith(`${serial}\t`)),
      restore: async () => {
        for (let i = 0; i < 10; i++) {
          if ((await adb(['connect', serial], { timeoutMs: 8000 })).stdout.includes('connected to')) return true;
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
        return false;
      } } } : {}) });
  // Playback is what the shipped FFmpeg decodes; a header alone is never credited as playing.
  const folder = await port.tools(), ffmpeg = folder && path.join(folder, 'ffmpeg.exe'), ffprobe = folder && path.join(folder, 'ffprobe.exe');
  const tools = !!ffmpeg && !!ffprobe && await exists(ffmpeg) && await exists(ffprobe);
  for (const file of result.files) {
    if (!file.path || !file.clip) continue;
    if (!tools) { file.clip.playback = 'unverified'; continue; }
    const read = await probeClip(ffprobe!, file.path);
    if (read) Object.assign(file.clip, read);
    const decoded = await decodeClip(ffmpeg!, file.path);
    file.clip.playback = decoded.ok ? 'decoded' : 'failed';
    if (!decoded.ok) { file.clip.playbackProblem = decoded.problem; file.clip.playable = false; continue; }
    const seconds = file.clip.durationMs ? Math.min(1, file.clip.durationMs / 2000) : 0;
    file.frame = await clipFrame(ffmpeg!, file.path, seconds) ?? undefined;
  }
  return { ...result, connection, tools };
}
