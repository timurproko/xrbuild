// The Quest video capture probe (Debug Tests: Headset video). It asks Meta's capture service for a video over the run's adb link,
// tries a short fixed list of start commands in order, and reports exactly what the headset answered and what file came of it.
// It is no product capture route: Headset video in the app stays unavailable until a probe log proves one.
// It changes no device property, pairing or mode, never records the generic Android screen, and leaves every file on the headset: it copies the one clip its own recording made and deletes nothing.
import { execFile as spawnFile, type ExecFileOptions } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AdbRun, AdbResult } from './headset-adb.ts';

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
/** What the shipped FFprobe and FFmpeg say of a copied clip. `unverified` means no tool was available, so nothing is claimed of the file. */
export interface ClipReading {
  playback: 'decoded' | 'failed' | 'unverified'; problem?: string;
  width?: number; height?: number; fps?: number | null; durationMs?: number | null; frames?: number | null;
  /** Each stream's kind and codec, such as video h264 or audio aac. */
  tracks?: string[]; stereo?: string | null;
}
export interface ProbedFile { /** A PNG of a frame of the clip, made by the shipped FFmpeg. */ frame?: string; name: string; bytes: number; pulled: boolean; clip?: ClipReading; path?: string; problem?: string; frameProblem?: string }
export interface VideoProbe {
  /** Why nothing was recorded, or what went wrong, when something did. */
  fault?: string;
  /** Ownership or the recorder's state could not be settled, so nothing more may be started on this headset. */
  unresolved?: boolean;
  attempts: ProbeAttempt[]; untried: string[]; used: string | null; source: string | null;
  startMs: number | null;
  recordedMs: number | null; endedBy: 'stop' | 'unconfirmed' | 'idle' | 'itself' | 'lost' | 'aborted' | null; stopAnswer: string | null; stopMs: number | null;
  /** The clip this probe's own recording made. It is copied, never removed: it stays on the headset. */
  files: ProbedFile[]; focus: { before: string | null; during: string | null; after: string | null };
  /** The headset's model and build, read-only, so a log names the firmware it answered for. */
  device: { model: string | null; build: string | null } | null;
  /** Files that appeared outside the probe's own recording and were left alone. */
  ambiguous: string[];
  /** The recorder property's last reading, quoted, so an answer that is neither 0 nor 1 is visible. */
  recorder: string | null;
}
export interface ProbeOptions {
  run: AdbRun; serial: string; directory: string; afterMs: number;
  /** Ends the probe early (the test stopped, timed out or its run was replaced): its own recording is stopped and the clip is left. */
  signal?: AbortSignal;
  /** The owning test's cleanup cutoff, read when each command is sent: once it has passed, nothing more is sent to the headset. */
  cutoff?: () => AbortSignal | undefined;
  copyMs?: number;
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

export async function probeVideo(o: ProbeOptions): Promise<VideoProbe> {
  const now = o.now ?? Date.now, sleep = o.sleep ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const poll = o.pollMs ?? 1000, confirmMs = o.confirmMs ?? 9000, settleMs = o.settleMs ?? 20_000, copyMs = o.copyMs ?? 20_000;
  const candidates = o.candidates ?? VIDEO_CANDIDATES;
  const probe: VideoProbe = { attempts: [], untried: candidates.map(candidate => candidate.id), used: null, source: null, startMs: null, recordedMs: null, endedBy: null, stopAnswer: null, stopMs: null, files: [],
    focus: { before: null, during: null, after: null }, device: null, ambiguous: [], recorder: null };
  const cutoffHit = () => o.cutoff?.()?.aborted === true;
  const shell = (args: string[], timeoutMs = 6000): Promise<AdbResult> => {
    const limit = o.cutoff?.();
    if (limit?.aborted) return Promise.resolve({ code: -1, stdout: '', stderr: '', transportFailure: 'timeout' });
    return o.run(['-s', o.serial, 'shell', ...args], { timeoutMs, ...(limit ? { signal: limit } : {}) });
  };
  const aborted = () => o.signal?.aborted === true;
  // The recorder's property reads exactly 1 or 0; anything else, or a failed read, is unknown and never taken for idle.
  const recording = async () => {
    const reply = await shell(['getprop', 'debug.oculus.capture.is_recording'], 4000);
    const value = reply.code === 0 ? reply.stdout.trim() : '';
    probe.recorder = reply.code === 0 ? JSON.stringify(value.slice(0, 20)) : 'unreadable';
    return value === '1' ? true : value === '0' ? false : null;
  };
  const list = async () => {
    const reply = await shell(['ls', '-1', VIDEO_FOLDER], 4000);
    if (reply.code !== 0 && !/No such file/i.test(reply.stdout + reply.stderr)) return null;
    return reply.stdout.split(/\r?\n/).map(line => line.trim()).filter(name => /^[\w.+=-]+\.mp4$/i.test(name));
  };
  // Null when the size could not be read: a failed read is never a size.
  const sizeOf = async (name: string) => { const reply = await shell(['stat', '-c', '%s', quote(`${VIDEO_FOLDER}/${name}`)], 4000); const size = Number(reply.stdout.trim()); return reply.code === 0 && Number.isFinite(size) ? size : null; };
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
  if (idle !== false) return { ...probe, fault: idle === null ? 'The headset did not say whether it was recording; nothing was started or stopped' : 'The headset was already recording; nothing was started or stopped' };
  probe.focus.before = await focus();
  const known = new Set(before);
  // null: the folder could not be listed, so nothing can be said of who made a file.
  const fresh = async () => { const now = await list(); return now && now.filter(name => !known.has(name)); };
  const first = await fresh();
  if (first === null) return { ...probe, fault: 'The headset did not list its video folder; nothing was started or stopped' };
  if (first.length) return { ...probe, fault: 'A video file appeared before the probe started, so another capture may be running; nothing was started or stopped' };

  // Stop and copy need positive ownership: a definite start reply, a recording seen, and exactly one new file. The recorder's flag is global and proves none of them.
  let seen = false, clipName: string | null = null, uncertain: string | null = null;
  const names = new Set<string>();
  const claim = async () => {
    const found = await fresh();
    if (found === null) { uncertain ??= 'The headset could not list its video folder, so the clip cannot be tied to this recording'; return; }
    for (const name of found.sort()) { names.add(name); clipName ??= name; }
    if (names.size > 1) uncertain ??= 'More than one new video file appeared, so none can be tied to this recording';
  };
  // Stop names no recording, so it is sent only while this run's own single new file is shown to be growing just before it.
  let lastSize: number | null = null;
  const mayStop = async () => {
    if (cutoffHit()) { uncertain = 'The cleanup time limit passed before Stop, so the recording was left alone'; return false; }
    await claim();
    if (!uncertain && !clipName) uncertain = 'No new video file is linked to the recording';
    if (uncertain) return false;
    const size = await sizeOf(clipName!), grew = size !== null && lastSize !== null && size > lastSize;
    if (size !== null) lastSize = size;
    if (cutoffHit()) uncertain = 'The cleanup time limit passed before Stop, so the recording was left alone';
    else if (!grew) uncertain = 'The clip was not shown growing just before Stop (two readable sizes, the later larger), so the recording is not shown to be this probe\'s';
    return !uncertain;
  };
  const unresolved = (stopSent = false) => { probe.unresolved = true; if (aborted()) probe.endedBy ??= 'aborted'; probe.fault = `${uncertain}; ${stopSent ? '' : 'no Stop was sent, so a recording may still be on, and '}none was copied`; probe.ambiguous = [...names]; clipName = null; };
  for (const [index, candidate] of candidates.entries()) {
    if (aborted()) break;
    const asked = now(), reply = await shell(candidate.start);
    const attempt: ProbeAttempt = { id: candidate.id, source: candidate.source, answer: brief(reply, o.serial), started: false };
    probe.attempts.push(attempt); probe.untried = candidates.slice(index + 1).map(next => next.id);
    // A start that timed out or died may have begun a recording that cannot be told from another capture: nothing more is sent. Only a clear refusal moves on.
    if (reply.transportFailure !== undefined) {
      attempt.answer += '; the reply never arrived, so admission is unresolved';
      if (!aborted()) await recording();
      probe.fault = 'A start command got no reply, so whether it started a recording is unknown; no Stop, copy or further start was sent'; probe.unresolved = true;
      return probe;
    }
    if (reply.code !== 0 || REFUSED.test(reply.stdout + reply.stderr)) continue;
    // After the test ends only two reads are made, to learn whether the accepted start is recording.
    let late = 0;
    while (!seen && now() - asked < confirmMs && (!aborted() || late++ < 2)) {
      if (await recording() === true) seen = true; else if (!aborted()) await sleep(poll);
    }
    if (!seen) {
      // It may still be starting, so nothing is stopped and no other command is tried on top of it.
      attempt.answer += `; no recording seen after ${Math.round(confirmMs / 1000)} s, so no Stop was sent`;
      probe.fault = 'A start was accepted but no recording was seen; no Stop was sent and nothing else was started'; probe.unresolved = true;
      break;
    }
    await claim();
    if (clipName) lastSize = await sizeOf(clipName);
    attempt.started = true;
    Object.assign(probe, { used: candidate.id, source: candidate.source, startMs: now() - asked });
    break;
  }
  if (!seen) { probe.fault ??= aborted() ? 'The test ended before a recording began' : 'No start command made the headset record'; return probe; }

  if (uncertain) { unresolved(); return probe; }
  const begun = now();
  let unreadable = 0;
  if (!aborted()) probe.focus.during = await focus();
  while (now() - begun < o.afterMs && !aborted() && !probe.endedBy) {
    await sleep(poll);
    await claim();
    if (uncertain) { unresolved(); return probe; }
    if (clipName) lastSize = (await sizeOf(clipName)) ?? lastSize;
    const state = await recording();
    if (state === null) { if (++unreadable >= 3) probe.endedBy = 'lost'; continue; }
    unreadable = 0;
    if (state === false) probe.endedBy = 'itself';
  }
  probe.recordedMs = now() - begun;
  const stopped = now();
  let finalized = probe.endedBy === 'itself';
  if (!probe.endedBy) {
    if (!await mayStop()) { unresolved(); return probe; }
    if (cutoffHit()) { uncertain = 'The cleanup time limit passed before Stop, so the recording was left alone'; unresolved(); return probe; }
    const stop = await shell(STOP);
    probe.stopAnswer = brief(stop, o.serial);
    finalized = stop.code === 0 && !REFUSED.test(stop.stdout + stop.stderr);
    if (!probe.endedBy) probe.endedBy = 'stop';
  }
  if (aborted()) {
    probe.endedBy = 'aborted'; finalized = false;
    const idleNow = await recording() === false;
    probe.unresolved = !idleNow;
    probe.fault = `The test ended during the recording; ${idleNow ? 'the recorder read as off' : 'the recorder was not confirmed stopped'} and the clip is left on the headset`;
  }
  else if (probe.endedBy === 'lost') { probe.unresolved = true; probe.fault = 'The recorder could not be read during the recording; it was not stopped and the clip is left on the headset'; finalized = false; }
  else {
    // A clip is finished once its file has held one size for two readings and the recorder reads idle.
    const until = now() + settleMs; let last = -1, steady = false;
    while (now() < until && !aborted() && !steady) {
      await sleep(poll); await claim();
      if (uncertain) break;
      const size = clipName ? await sizeOf(clipName) : null;
      steady = size !== null && size > 0 && size === last; last = size ?? -1;
    }
    probe.stopMs = now() - stopped;
    if (!aborted()) probe.focus.after = await focus();
    const after = await recording();
    if (after === true) { probe.fault = 'The headset kept recording after Stop'; probe.unresolved = true; }
    // The Stop reply and the recorder's reading are reported apart: idle after a refused Stop is not credited to Stop.
    if (probe.endedBy === 'stop') probe.endedBy = after !== false ? 'unconfirmed' : finalized ? 'stop' : 'idle';
    finalized = finalized && steady && after === false && !aborted();
    if (!finalized && !probe.fault) probe.fault = 'The clip was not confirmed finished, so it was not copied';
  }
  if (!aborted() && !uncertain) await claim();
  if (uncertain) { const fault = probe.fault; unresolved(true); if (fault) probe.fault = `${fault}; ${probe.fault}`; }
  if (!clipName && !probe.fault) probe.fault = 'The headset recorded but left no video file';
  if (clipName) {
    const entry: ProbedFile = { name: clipName, bytes: (await sizeOf(clipName)) ?? 0, pulled: false };
    probe.files.push(entry);
    if (!finalized || aborted()) entry.problem = 'not copied: the clip was not confirmed finished';
    else {
      await fs.mkdir(o.directory, { recursive: true });
      const target = path.join(o.directory, clipName);
      const pulled = await o.run(['-s', o.serial, 'pull', `${VIDEO_FOLDER}/${clipName}`, target], { timeoutMs: copyMs, ...(o.signal ? { signal: o.signal } : {}) });
      if (pulled.code !== 0) entry.problem = `the file could not be copied (${brief(pulled, o.serial)})`;
      else {
        const local = await fs.stat(target).then(stats => stats.size, () => -1);
        // A copy is named only when it is on disk.
        if (local >= 0) { entry.pulled = true; entry.path = target; }
        if (entry.bytes <= 0 || local !== entry.bytes) entry.problem = `the copy is ${local < 0 ? 'missing' : `${local} bytes`}, the headset file is ${entry.bytes}`;
      }
    }
  }
  // Anything else that appeared meanwhile is no proof of ownership: it is named and left alone.
  if (!aborted()) probe.ambiguous = [...new Set([...probe.ambiguous, ...((await fresh()) ?? []).filter(name => name !== clipName)])];
  return probe;
}

/** A tool that could not finish (it did not start, was cancelled or timed out) says nothing of the file; only its own exit with a message does. */
/** execFile that reports a program that cannot start through its callback: on Windows it can throw instead. */
function execFile(file: string, args: string[], options: ExecFileOptions, done: (error: (Error & { code?: unknown }) | null, stdout: string, stderr: string) => void) {
  try { spawnFile(file, args, { ...options, encoding: 'utf8' }, (error, stdout, stderr) => done(error, stdout, stderr)); }
  catch (error) { done(error as Error, '', ''); }
}
const unfinished = (error: { code?: unknown } | null) => error !== null && typeof error.code !== 'number';

/** One frame of a clip as a PNG beside it, decoded by the shipped FFmpeg, half way into a short clip and a second into a longer one. Null when it cannot be made. */
export function clipFrame(ffmpeg: string, clip: string, atSeconds = 1, signal?: AbortSignal): Promise<string | null> {
  const png = clip.replace(/\.mp4$/i, '') + '.png';
  if (signal?.aborted) return Promise.resolve(null);
  return new Promise(resolve => execFile(ffmpeg, ['-y', '-v', 'error', '-ss', String(atSeconds), '-i', clip, '-frames:v', '1', '-vf', 'scale=480:-2', png], { windowsHide: true, timeout: 30_000, ...(signal ? { signal } : {}) },
    error => resolve(error ? null : png)));
}

/** A bounded decode of the first seconds of a clip by the shipped FFmpeg. `unavailable` means the tool did not finish, so nothing is known of the clip. */
export function decodeClip(ffmpeg: string, clip: string, signal?: AbortSignal): Promise<{ ok: boolean; unavailable?: boolean; problem?: string }> {
  if (signal?.aborted) return Promise.resolve({ ok: false, unavailable: true, problem: 'FFmpeg was cancelled' });
  return new Promise(resolve => execFile(ffmpeg, ['-v', 'error', '-t', '20', '-i', clip, '-map', '0:v:0', '-f', 'null', '-'], { windowsHide: true, timeout: 60_000, ...(signal ? { signal } : {}) },
    (error, _out, stderr) => resolve(unfinished(error) ? { ok: false, unavailable: true, problem: 'FFmpeg did not finish (cancelled, timed out or could not start)' }
      : error || stderr.trim() ? { ok: false, problem: (stderr.trim().split(/\r?\n/)[0] ?? String(error)).replace(/[A-Za-z]:[\\/][^\s'"]*/g, '[path]').slice(0, 160) } : { ok: true })));
}

/** The shipped FFprobe's reading of a clip: the numbers a player would use, and the stereo tag when the file carries one. Null when it says the file cannot be read, 'unavailable' when it did not finish. */
export function probeClip(ffprobe: string, clip: string, signal?: AbortSignal): Promise<Pick<ClipReading, 'width' | 'height' | 'fps' | 'durationMs' | 'frames' | 'tracks' | 'stereo'> | null | 'unavailable'> {
  if (signal?.aborted) return Promise.resolve('unavailable');
  return new Promise(resolve => execFile(ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', clip], { windowsHide: true, timeout: 30_000, ...(signal ? { signal } : {}) }, (error, out) => {
    if (unfinished(error)) return resolve('unavailable');
    if (error) return resolve(null);
    try {
      type Stream = { codec_type?: string; codec_name?: string; width?: number; height?: number; avg_frame_rate?: string; nb_frames?: string; duration?: string; side_data_list?: { side_data_type?: string; type?: string }[] };
      const streams = (JSON.parse(out) as { streams?: Stream[] }).streams ?? [], video = streams.find(stream => stream.codec_type === 'video');
      if (!video?.width || !video.height) return resolve(null);
      const [n, d] = (video.avg_frame_rate ?? '0/1').split('/').map(Number);
      resolve({ width: video.width, height: video.height, fps: d ? Math.round(n / d * 10) / 10 : null, durationMs: video.duration ? Math.round(Number(video.duration) * 1000) : null, frames: video.nb_frames ? Number(video.nb_frames) : null,
        tracks: streams.map(stream => `${stream.codec_type} ${stream.codec_name}`), stereo: video.side_data_list?.find(data => data.side_data_type === 'Stereo 3D')?.type ?? null });
    } catch { resolve(null); }
  }));
}
