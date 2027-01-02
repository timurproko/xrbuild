// The Quest video capture probe (Debug Tests: Headset video). It asks Meta's capture service for a video over the run's adb link,
// tries a short fixed list of start commands in order, and reports exactly what the headset answered and what file came of it.
// It is no product capture route: Headset video in the app stays unavailable until a probe log proves one.
// It changes no device property, pairing or mode, never records the generic Android screen, and removes only the files it made.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AdbRun, AdbResult } from './headset-adb.ts';
import { children, readTopLevel } from './mp4.ts';

export const VIDEO_SERVICE = 'com.oculus.metacam/.capture.CaptureService';
export const VIDEO_FOLDER = '/sdcard/Oculus/VideoShots';
const STOP = ['am', 'startservice', '-n', VIDEO_SERVICE, '-a', 'STOP_INTERNAL_CAPTURE_TO_DISK'];
const SIZE = ['--ei', 'recording_width', '1920', '--ei', 'recording_height', '1080'];
const START = ['-n', VIDEO_SERVICE, '-a', 'START_INTERNAL_CAPTURE_TO_DISK'];

export interface VideoCandidate { id: string; label: string; source: string; start: string[] }
/** The start commands tried, in this order. Meta documents none of them for adb; each names where it comes from. */
export const VIDEO_CANDIDATES: readonly VideoCandidate[] = Object.freeze([
  { id: 'foreground-1080', label: 'Foreground service, 1920x1080', start: ['am', 'start-foreground-service', ...START, ...SIZE],
    source: 'Meta metavr CLI "capture video start --width --height" (meta-quest/agentic-tools docs/metavr-cli.md) and the command text of its binary; run on a Quest 3 in twinkling-reality/halora quest-headset-in-the-loop.md' },
  { id: 'service-1080', label: 'Plain service, 1920x1080', start: ['am', 'startservice', ...START, ...SIZE],
    source: 'The same intent through startservice, the call headset-adb.ts already uses for TAKE_SCREENSHOT, for a shell that refuses start-foreground-service' },
  { id: 'service-default', label: 'Plain service, the service\'s own size', start: ['am', 'startservice', ...START],
    source: 'metavr CLI without --width and --height: the size the capture service picks itself' },
]);

/** One start command tried: where it comes from, and the headset's answer, bounded and with the link's address and serial left out. */
export interface ProbeAttempt { id: string; source: string; answer: string; started: boolean }
export interface ClipReading {
  bytes: number; durationMs: number | null; width: number | null; height: number | null; frames: number | null; fps: number | null;
  /** Each track's kind and the format it names, such as video avc1 or audio mp4a. */
  tracks: string[]; stereo: string | null; playable: boolean; problem?: string;
  /** decoded: the shipped FFmpeg decoded the first seconds; failed: it could not; unverified: no tool was available, so only the header was read. */
  playback?: 'decoded' | 'failed' | 'unverified'; playbackProblem?: string;
}
export interface ProbedFile { /** A PNG of the clip's first second, when FFmpeg is beside the display host. */ frame?: string; name: string; bytes: number; pulled: boolean; removed: boolean; clip?: ClipReading; path?: string; problem?: string }
export interface VideoProbe {
  /** Why nothing was recorded, when nothing was. */
  fault?: string;
  attempts: ProbeAttempt[]; untried: string[]; used: string | null; source: string | null;
  confirmed: 'property' | 'file' | null; startMs: number | null;
  recordedMs: number | null; endedBy: 'stop' | 'itself' | 'lost' | null; stopAnswer: string | null; stopMs: number | null;
  files: ProbedFile[]; focus: { before: string | null; during: string | null; after: string | null };
  /** The service ended a clip at its cap and began another by itself. */
  rollover?: boolean;
  /** The headset's model and build, read-only, so a log names the firmware it answered for. */
  device: { model: string | null; build: string | null } | null;
  /** Files this probe made that are still on the headset, and files that appeared outside its own recording and were left alone. */
  kept: string[]; ambiguous: string[];
  /** The recording was cut short to fit the call's budget, the link was lost without the probe dropping it, or the test ended first. */
  truncated?: boolean; linkLost?: boolean; aborted?: boolean;
  loss?: { dropped: boolean; down: boolean; back: boolean; backMs: number | null; recordingAfter: boolean | null };
}
export type VideoEnd = { kind: 'stop'; afterMs: number } | { kind: 'cap'; waitMs: number };
export interface ProbeOptions {
  run: AdbRun; serial: string; directory: string; end: VideoEnd;
  /** Drops the link afterMs into the clip and brings it back; `restore` says whether adb answers again. */
  loss?: { afterMs: number; drop(): Promise<void>; /** Whether the link was seen to be down after the drop. */ down(): Promise<boolean>; restore(): Promise<boolean>; waitMs: number };
  /** Ends the probe early (the test stopped or its run was replaced): its own recording is stopped and every clip is left on the headset. */
  signal?: AbortSignal;
  /** Everything the call may take, recording, Stop, settle and copy together. */
  budgetMs?: number; copyMs?: number;
  candidates?: readonly VideoCandidate[];
  pollMs?: number; confirmMs?: number; settleMs?: number;
  now?: () => number; sleep?: (ms: number) => Promise<void>;
}

const NOTICE = /^\* daemon (?:not running; starting now(?: at tcp:\d+)?|started successfully)\s*\*?$/i;
/** What the headset said, for a log: bounded, with the address and serial of the link left out. */
export function brief(reply: AdbResult, serial: string): string {
  const text = `${reply.stdout}\n${reply.stderr}`.split(/\r?\n/).map(line => line.trim()).filter(line => line && !NOTICE.test(line)).join(' | ');
  const safe = text.replaceAll(serial, 'the link').replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, 'an address').replace(/[^\x20-\x7e]/g, '').slice(0, 160);
  const word = reply.transportFailure === 'timeout' ? 'adb timed out' : reply.transportFailure ? 'adb could not run' : `exit ${reply.code}`;
  return safe ? `${word}: ${safe}` : word;
}
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
const REFUSED = /Error:|Exception|Unable to|not found|not allowed|Permission Denial|Security/i;

/** The header of a finished MP4: what a player would need to open it. A file with no movie header is not playable. */
export async function readClip(file: string): Promise<ClipReading> {
  const empty = (bytes: number, problem: string): ClipReading => ({ bytes, durationMs: null, width: null, height: null, frames: null, fps: null, tracks: [], stereo: null, playable: false, problem });
  const handle = await fs.open(file, 'r');
  try {
    const { size } = await handle.stat();
    const { boxes } = await readTopLevel(handle, size).catch(() => ({ boxes: [] }));
    const moov = boxes.find(box => box.type === 'moov');
    if (!moov) return empty(size, boxes.some(box => box.type === 'mdat') ? 'the file holds media but no movie header' : 'the file holds no MP4 boxes');
    if (moov.size > 16 << 20) return empty(size, 'the movie header is too large to read');
    const bytes = Buffer.alloc(moov.size);
    await handle.read(bytes, 0, moov.size, moov.start);
    const inner = (parent: { start: number; size: number; headerSize: number }, type: string) => children(bytes, parent.start + parent.headerSize, parent.start + parent.size).filter(box => box.type === type);
    const top = { start: 0, size: moov.size, headerSize: moov.headerSize };
    const mvhd = inner(top, 'mvhd')[0];
    let movieScale = 0, movieTicks = 0;
    if (mvhd) {
      const at = mvhd.start + 8, version = bytes[at];
      movieScale = bytes.readUInt32BE(at + (version === 1 ? 20 : 12));
      movieTicks = version === 1 ? Number(bytes.readBigUInt64BE(at + 24)) : bytes.readUInt32BE(at + 16);
    }
    const reading = empty(size, ''); delete reading.problem;
    reading.durationMs = movieScale ? Math.round(movieTicks * 1000 / movieScale) : null;
    for (const trak of inner(top, 'trak')) {
      const mdia = inner(trak, 'mdia')[0], tkhd = inner(trak, 'tkhd')[0];
      if (!mdia) continue;
      const hdlr = inner(mdia, 'hdlr')[0], kind = hdlr ? bytes.toString('latin1', hdlr.start + 8 + 8, hdlr.start + 8 + 12) : '';
      const stbl = inner(inner(mdia, 'minf')[0] ?? mdia, 'stbl')[0];
      const stsd = stbl && inner(stbl, 'stsd')[0], format = stsd ? bytes.toString('latin1', stsd.start + 8 + 12, stsd.start + 8 + 16) : '?';
      reading.tracks.push(`${kind === 'vide' ? 'video' : kind === 'soun' ? 'audio' : kind || 'unknown'} ${format}`);
      if (kind !== 'vide' || reading.width !== null) continue;
      if (tkhd) { const at = tkhd.start + 8, wide = bytes[at] === 1 ? 88 : 76; reading.width = bytes.readUInt32BE(at + wide) >>> 16; reading.height = bytes.readUInt32BE(at + wide + 4) >>> 16; }
      const stts = stbl && inner(stbl, 'stts')[0];
      if (stts) {
        const entries = bytes.readUInt32BE(stts.start + 12);
        let frames = 0, ticks = 0;
        for (let i = 0; i < entries && stts.start + 16 + i * 8 + 8 <= stts.start + stts.size; i++) {
          const count = bytes.readUInt32BE(stts.start + 16 + i * 8), delta = bytes.readUInt32BE(stts.start + 20 + i * 8);
          frames += count; ticks += count * delta;
        }
        const mdhd = inner(mdia, 'mdhd')[0], scale = mdhd ? bytes.readUInt32BE(mdhd.start + 8 + (bytes[mdhd.start + 8] === 1 ? 20 : 12)) : 0;
        reading.frames = frames;
        if (scale && ticks) reading.fps = Math.round(frames * scale / ticks * 10) / 10;
      }
      // A stereo clip can carry Google's stereo-video box (st3d) in its sample entry; a mono one has none.
      const mark = stsd ? bytes.indexOf('st3d', stsd.start) : -1;
      if (stsd && mark > 0 && mark < stsd.start + stsd.size) reading.stereo = ['mono', 'top-bottom', 'left-right', 'custom'][bytes[mark + 8]] ?? 'unknown';
    }
    reading.playable = reading.tracks.some(track => track.startsWith('video')) && (reading.frames ?? 0) > 0 && (reading.width ?? 0) > 0;
    if (!reading.playable) reading.problem = 'the file has no video frames';
    return reading;
  } catch (error) { return empty(0, `the file could not be read (${(error as Error).message})`); }
  finally { await handle.close(); }
}

export async function probeVideo(o: ProbeOptions): Promise<VideoProbe> {
  const now = o.now ?? Date.now, sleep = o.sleep ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const poll = o.pollMs ?? 1000, confirmMs = o.confirmMs ?? 9000, settleMs = o.settleMs ?? 20_000, copyMs = o.copyMs ?? 20_000;
  const candidates = o.candidates ?? VIDEO_CANDIDATES;
  const probe: VideoProbe = { attempts: [], untried: candidates.map(candidate => candidate.id), used: null, source: null, confirmed: null, startMs: null, recordedMs: null, endedBy: null, stopAnswer: null, stopMs: null, files: [],
    focus: { before: null, during: null, after: null }, device: null, kept: [], ambiguous: [] };
  const shell = (args: string[], timeoutMs = 6000) => o.run(['-s', o.serial, 'shell', ...args], { timeoutMs });
  const aborted = () => o.signal?.aborted === true;
  const recording = async () => { const reply = await shell(['getprop', 'debug.oculus.capture.is_recording'], 4000); return reply.code === 0 ? reply.stdout.trim() === '1' : null; };
  const list = async () => {
    const reply = await shell(['ls', '-1', VIDEO_FOLDER], 4000);
    if (reply.code !== 0 && !/No such file/i.test(reply.stdout + reply.stderr)) return null;
    return reply.stdout.split(/\r?\n/).map(line => line.trim()).filter(name => /^[\w.+=-]+\.mp4$/i.test(name));
  };
  const sizeOf = async (name: string) => { const reply = await shell(['stat', '-c', '%s', quote(`${VIDEO_FOLDER}/${name}`)], 4000); return reply.code === 0 ? Number(reply.stdout.trim()) || 0 : 0; };
  const prop = async (name: string) => { const reply = await shell(['getprop', name], 4000); return reply.code === 0 ? reply.stdout.trim().replace(/[^\x20-\x7e]/g, '').replaceAll(o.serial, 'the link').slice(0, 60) || null : null; };
  // Only a package name is kept of what the headset shows: never a title, a path or any other text.
  const focus = async () => {
    const reply = await shell(['dumpsys', 'window'], 8000);
    const found = /mCurrentFocus=Window\{[^}]*? ([\w.]+)\/[\w.$]+\}/.exec(reply.stdout);
    return reply.code === 0 ? found?.[1] ?? 'none' : null;
  };

  if ((await o.run(['-s', o.serial, 'shell', 'pm', 'path', 'com.oculus.metacam'], { timeoutMs: 5000 })).code !== 0) return { ...probe, fault: 'Meta\'s capture service (com.oculus.metacam) is not installed' };
  probe.device = { model: await prop('ro.product.model'), build: await prop('ro.build.display.id') };
  const before = await list();
  if (before === null) return { ...probe, fault: 'The headset did not list its video folder' };
  const idle = await recording();
  if (idle !== false) return { ...probe, fault: idle === null ? 'The headset did not report whether it was recording; nothing was started or stopped' : 'The headset was already recording; nothing was started or stopped' };
  probe.focus.before = await focus();
  const known = new Set(before);
  // A file is the probe's only when it first showed up while the probe's own recording was running.
  const created = new Set<string>();
  const fresh = async () => (await list() ?? []).filter(name => !known.has(name));
  const claim = async () => { for (const name of await fresh()) created.add(name); };
  if ((await fresh()).length) return { ...probe, fault: 'A video file appeared before the probe started, so another capture may be running; nothing was started or stopped' };

  let started = false;
  for (const [index, candidate] of candidates.entries()) {
    if (aborted()) break;
    const asked = now(), reply = await shell(candidate.start);
    const accepted = reply.code === 0 && !REFUSED.test(reply.stdout + reply.stderr);
    const attempt: ProbeAttempt = { id: candidate.id, source: candidate.source, answer: brief(reply, o.serial), started: false };
    probe.attempts.push(attempt); probe.untried = candidates.slice(index + 1).map(next => next.id);
    if (!accepted) continue;
    let confirmed: VideoProbe['confirmed'] = null;
    while (!confirmed && now() - asked < confirmMs && !aborted()) {
      if (await recording() === true) confirmed = 'property';
      else if ((await fresh()).length) confirmed = 'file';
      else await sleep(poll);
    }
    if (!confirmed) { attempt.answer += `; no recording after ${Math.round(confirmMs / 1000)} s`; await shell(STOP); continue; }
    await claim();
    attempt.started = true; started = true;
    Object.assign(probe, { used: candidate.id, source: candidate.source, confirmed, startMs: now() - asked });
    break;
  }
  if (!started) probe.fault = aborted() ? 'The test ended before a recording began' : 'No start command made the headset record';
  else {
    const begun = now();
    let endedBy: VideoProbe['endedBy'] = null, dropped = false, unreadable = 0;
    const asked = o.end.kind === 'stop' ? o.end.afterMs : o.end.waitMs;
    // One deadline for the call: the recording, its Stop and settle, and the copy all fit in the budget.
    const limit = o.budgetMs === undefined ? asked : Math.max(1000, Math.min(asked, o.budgetMs - settleMs - copyMs - 5000));
    if (limit < asked) probe.truncated = true;
    probe.focus.during = await focus();
    while (now() - begun < limit && !aborted()) {
      await sleep(poll);
      if (o.loss && !dropped && now() - begun >= o.loss.afterMs) {
        dropped = true;
        const lost = now();
        await o.loss.drop();
        await sleep(Math.min(3000, o.loss.waitMs));
        const down = await o.loss.down();
        const back = await o.loss.restore();
        const recordingAfter = back ? await recording() : null;
        probe.loss = { dropped: true, down, back, backMs: back ? now() - lost : null, recordingAfter };
        if (!back) { endedBy = 'lost'; break; }
      }
      await claim();
      const state = await recording();
      if (state === null) { if (++unreadable >= 3) { endedBy = 'lost'; probe.linkLost = true; break; } continue; }
      unreadable = 0;
      if (state === false) { endedBy = 'itself'; break; }
    }
    probe.recordedMs = now() - begun;
    let stopOk = endedBy === 'itself';
    // A clip is finished once every file it made has held one size for two readings.
    const settle = async () => {
      const until = now() + settleMs, last = new Map<string, number>();
      while (now() < until && !aborted()) {
        await sleep(poll);
        await claim();
        const sizes = await Promise.all([...created].map(async name => [name, await sizeOf(name)] as const));
        const steady = sizes.length > 0 && sizes.every(([name, size]) => size > 0 && last.get(name) === size);
        for (const [name, size] of sizes) last.set(name, size);
        if (steady) return true;
      }
      return false;
    };
    let finalized = false;
    if (aborted()) {
      // The test ended: stop what this probe started and leave every clip on the headset.
      if (started) await shell(STOP);
      probe.aborted = true; probe.fault = 'The test ended during the recording; the recording was stopped and any clip is left on the headset';
    } else if (endedBy === 'lost') {
      probe.fault = probe.linkLost ? 'The link to the headset was lost during the recording; the clip was not read and is left on the headset' : 'The link did not come back, so the clip was not read and is left on the headset';
    } else {
      const stopped = now();
      if (endedBy === 'itself') {
        await sleep(3000);
        if (await recording() === true) { const stop = await shell(STOP); probe.stopAnswer = brief(stop, o.serial); stopOk = stop.code === 0 && !REFUSED.test(stop.stdout + stop.stderr); }
      } else {
        const stop = await shell(STOP);
        probe.stopAnswer = brief(stop, o.serial); endedBy = 'stop'; stopOk = stop.code === 0 && !REFUSED.test(stop.stdout + stop.stderr);
        probe.recordedMs = stopped - begun;
      }
      finalized = await settle();
      probe.stopMs = now() - stopped;
      probe.focus.after = await focus();
      const after = await recording();
      if (after === true) probe.fault = 'The headset kept recording after Stop';
      finalized = finalized && stopOk && after === false;
      if (!finalized && !probe.fault) probe.fault = 'The clip was not confirmed finished, so it is left on the headset';
    }
    probe.endedBy = endedBy;
    probe.rollover = created.size > 1;
    if (!created.size && !probe.fault) probe.fault = 'The headset recorded but left no video file';
    await copyAndRemove(finalized);
    // Anything that showed up outside the recording's own window is no proof of ownership: it is named and left.
    probe.ambiguous = (await fresh()).filter(name => !created.has(name));
  }
  return probe;

  // The files this probe's own recording made are copied and read; each is removed from the headset only when the recording was
  // confirmed finished, the local copy has the headset file's exact size and its header reads as a video. Otherwise it is kept and named.
  async function copyAndRemove(finalized: boolean) {
    if (!created.size) return;
    await fs.mkdir(o.directory, { recursive: true });
    for (const name of [...created].sort()) {
      const entry: ProbedFile = { name, bytes: await sizeOf(name), pulled: false, removed: false };
      const target = path.join(o.directory, name);
      if (probe.aborted || probe.endedBy === 'lost') { probe.files.push({ ...entry, problem: 'not copied: the link or the test ended' }); probe.kept.push(name); continue; }
      const pulled = await o.run(['-s', o.serial, 'pull', `${VIDEO_FOLDER}/${name}`, target], { timeoutMs: copyMs });
      let verified = false;
      if (pulled.code === 0) {
        entry.pulled = true; entry.path = target;
        const local = await fs.stat(target).then(stats => stats.size, () => -1);
        verified = entry.bytes > 0 && local === entry.bytes;
        entry.clip = await readClip(target);
        if (!verified) entry.problem = `the copy is ${local < 0 ? 'missing' : `${local} bytes`}, the headset file is ${entry.bytes}`;
      } else entry.problem = `the file could not be copied (${brief(pulled, o.serial)})`;
      if (finalized && verified && entry.clip?.playable) entry.removed = (await shell(['rm', quote(`${VIDEO_FOLDER}/${name}`)], 6000)).code === 0;
      if (!entry.removed) probe.kept.push(name);
      probe.files.push(entry);
    }
  }
}

/** One frame of a clip as a PNG beside it, decoded by the shipped FFmpeg, half way into a short clip and a second into a longer one. Null when it cannot be made. */
export function clipFrame(ffmpeg: string, clip: string, atSeconds = 1): Promise<string | null> {
  const png = clip.replace(/\.mp4$/i, '') + '.png';
  return new Promise(resolve => execFile(ffmpeg, ['-y', '-v', 'error', '-ss', String(atSeconds), '-i', clip, '-frames:v', '1', '-vf', 'scale=480:-2', png], { windowsHide: true, timeout: 30_000 },
    error => resolve(error ? null : png)));
}

/** A bounded decode of the first seconds of a clip by the shipped FFmpeg: whether the video really plays, with what it said when it does not. */
export function decodeClip(ffmpeg: string, clip: string): Promise<{ ok: boolean; problem?: string }> {
  return new Promise(resolve => execFile(ffmpeg, ['-v', 'error', '-t', '20', '-i', clip, '-map', '0:v:0', '-f', 'null', '-'], { windowsHide: true, timeout: 60_000 },
    (error, _out, stderr) => resolve(error || stderr.trim() ? { ok: false, problem: (stderr.trim().split(/\r?\n/)[0] ?? String(error)).replace(/[A-Za-z]:[\\/][^\s'"]*/g, '[path]').slice(0, 160) } : { ok: true })));
}

/** The shipped FFprobe's reading of a clip's video stream: the numbers a player would use, not a header guess. */
export function probeClip(ffprobe: string, clip: string): Promise<{ width: number; height: number; fps: number | null; durationMs: number | null; frames: number | null } | null> {
  return new Promise(resolve => execFile(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate,nb_frames,duration', '-of', 'json', clip], { windowsHide: true, timeout: 30_000 }, (error, out) => {
    if (error) return resolve(null);
    try {
      const stream = (JSON.parse(out) as { streams?: { width?: number; height?: number; avg_frame_rate?: string; nb_frames?: string; duration?: string }[] }).streams?.[0];
      if (!stream?.width || !stream.height) return resolve(null);
      const [n, d] = (stream.avg_frame_rate ?? '0/1').split('/').map(Number);
      resolve({ width: stream.width, height: stream.height, fps: d ? Math.round(n / d * 10) / 10 : null, durationMs: stream.duration ? Math.round(Number(stream.duration) * 1000) : null, frames: stream.nb_frames ? Number(stream.nb_frames) : null });
    } catch { resolve(null); }
  }));
}
