import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { countDown } from './waits.mjs';

const START = /^\s*\d+\.\d+ \[host\] app-host start, exe dir (.+)$/;
const STORAGE = /^\s*\d+\.\d+ \[host\] data (.+), logs (.+)$/;
const HANDS = /^\s*\d+\.\d+ \[hands\] (.+)$/;

const execute = promisify(execFile);

// Windows expands Local AppData from the calling process's USERPROFILE, so the folder is read in the child's environment.
export async function windowsKnownFolder(low, signal, env = process.env) {
  const id = low ? 'A520A1A4-1780-4FF6-BD18-167343C5AF16' : 'F1B32785-6FBA-4FCF-9D55-7B8E7F157091';
  const script = `$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false);\n` +
    `Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class KnownFolder { [DllImport("shell32.dll")] public static extern int SHGetKnownFolderPath(ref Guid id, uint flags, IntPtr token, out IntPtr path); }';\n` +
    `$id = [Guid]'${id}'; $ptr = [IntPtr]::Zero; $hr = [KnownFolder]::SHGetKnownFolderPath([ref]$id, 0, [IntPtr]::Zero, [ref]$ptr);\n` +
    `if ($hr -ne 0) { throw "Windows known folder failed: $hr" }; try { [Console]::Out.Write([Runtime.InteropServices.Marshal]::PtrToStringUni($ptr)) } finally { [Runtime.InteropServices.Marshal]::FreeCoTaskMem($ptr) }`;
  const { stdout } = await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env, windowsHide: true, signal, encoding: 'utf8' });
  const folder = stdout.trim();
  if (!path.isAbsolute(folder)) throw new Error('Windows app data known folder is unavailable.');
  return folder;
}

const PROFILE = ['HOME', 'USERPROFILE', 'LOCALAPPDATA'];

// The environment of a normal launch: no panel data or log folder, and, from a development panel, the user profile
// its launcher had (XRB_DEV_PROFILE, from devSnapshotEnv in packages/control-panel/src/dev-workspace.ts) instead of
// its sandbox home, which would put an unassigned package's data, logs and engine cache in the disposable snapshot.
export function standaloneEnvironment(env) {
  const child = Object.fromEntries(Object.entries(env).filter(([key]) => !/^APP_HOST_(DATA|LOG)_DIR$/i.test(key)));
  const record = env.XRB_DEV_PROFILE;
  if (record === undefined) return child;
  let profile;
  try { profile = JSON.parse(record); } catch { profile = null; }
  if (!profile || typeof profile !== 'object' || PROFILE.some(name => profile[name] !== null && typeof profile[name] !== 'string')) {
    throw new Error('The development panel did not record a readable user profile. Restart it before checking an installed package.');
  }
  for (const key of Object.keys(child)) if (PROFILE.includes(key.toUpperCase()) || key.toUpperCase() === 'XRB_DEV_PROFILE') delete child[key];
  for (const name of PROFILE) if (profile[name] !== null) child[name] = profile[name];
  return child;
}

const safeSegment = value => typeof value === 'string' && value.length > 0 && Buffer.byteLength(value, 'utf8') <= 64 &&
  !/[\\/:*?"<>|\x00-\x1f]/.test(value) && !/^\.+$/.test(value) && !/[. ]$/.test(value) &&
  !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(value);

/**
 * The installed package an executable belongs to: its app.json, data folder, packaged host log and SHA-256. Debug Tests
 * reads it under Prerequisites (Verify) and hands it to the check, which then only starts the executable.
 */
export function verifyInstalledPackage(selected, { env = process.env, signal, knownFolder = windowsKnownFolder } = {}) {
  return identifyPackage(selected, standaloneEnvironment(env), signal, knownFolder);
}
async function identifyPackage(selected, env, signal, knownFolder) {
  const exe = path.resolve(selected);
  if (path.extname(exe).toLowerCase() !== '.exe' || !fs.statSync(exe, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`Not an installed package executable: ${exe}`);
  }
  const cwd = path.dirname(exe);
  const manifest = path.join(cwd, 'app.json');
  let config;
  try { config = JSON.parse(fs.readFileSync(manifest, 'utf8')); }
  catch (error) { throw new Error(`The installed executable needs a readable app.json beside it: ${error.message}`); }
  if (!config || Array.isArray(config) || typeof config !== 'object') throw new Error(`Expected a package configuration in ${manifest}.`);
  const stem = path.basename(exe, path.extname(exe));
  let data;
  if (config.packageStorage !== undefined) {
    const storage = config.packageStorage;
    if (!storage || typeof storage !== 'object' || Array.isArray(storage) || storage.version !== 1 ||
        !Object.hasOwn(storage, 'domain') || !(storage.domain === null || safeSegment(storage.domain)) ||
        !safeSegment(storage.packageId) || storage.packageId.toLowerCase() !== stem.toLowerCase() ||
        (storage.domain === null && storage.packageId.toLowerCase() === 'host') || config.dataFolder !== undefined) {
      throw new Error(`The installed package declares an invalid storage identity in ${manifest}.`);
    }
    const base = await knownFolder(storage.domain !== null, signal, env);
    if (!path.isAbsolute(base)) throw new Error('Windows app data known folder is unavailable.');
    data = path.join(base, storage.domain ?? 'Apps', storage.packageId);
  } else {
    const folder = config.dataFolder ?? '';
    if (folder !== '' && !safeSegment(folder)) throw new Error(`The installed package declares an invalid dataFolder in ${manifest}.`);
    if (!env.LOCALAPPDATA || !path.isAbsolute(env.LOCALAPPDATA)) throw new Error('Windows Local AppData is not available in this session.');
    data = path.join(env.LOCALAPPDATA, folder, stem);
  }
  const logDir = path.join(data, 'logs');
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(exe, { signal })) hash.update(chunk);
  return { exe, cwd, data, logDir, file: path.join(logDir, 'host.log'), sha256: hash.digest('hex'), version: config.appVersion };
}

const identity = stat => stat?.isFile() ? `${stat.dev}:${stat.ino}:${stat.birthtimeNs}` : null;
const fileIdentity = file => identity(fs.statSync(file, { bigint: true, throwIfNoEntry: false }));
const samePath = (a, b) => path.relative(a, b) === '';

function readCapture(pkg, previous, observed, stdout) {
  const start = stdout.find(line => START.test(line));
  const storage = stdout.find(line => STORAGE.test(line));
  if (!start || !storage || !samePath(START.exec(start)[1], pkg.cwd)
      || !samePath(STORAGE.exec(storage)[1], pkg.data) || !samePath(STORAGE.exec(storage)[2], pkg.logDir)) {
    throw new Error('The child did not report startup in the installed executable and data folders.');
  }
  const fd = fs.openSync(pkg.file, 'r');
  try {
    const current = identity(fs.fstatSync(fd, { bigint: true }));
    if (!current || current === previous || (observed !== undefined && current !== observed)) throw new Error('The log was not replaced by this launch or changed again during capture.');
    const text = fs.readFileSync(fd, 'utf8');
    const lines = text.split(/\r?\n/);
    if (lines[0] !== start || lines[1] !== storage) throw new Error('The log startup records do not match the launched child.');
    return text.trimEnd();
  } finally { fs.closeSync(fd); }
}

// A stop must target only the child. Ask its window to close before using the live child handle as a fallback.
function requestClose(child) {
  return new Promise(resolve => execFile('taskkill.exe', ['/PID', String(child.pid)], { windowsHide: true, timeout: 3000 }, () => resolve()));
}

async function until(ms, ...events) {
  const timer = new AbortController();
  try { return await Promise.race([...events, delay(ms, { kind: 'time' }, { signal: timer.signal })]); }
  finally { timer.abort(); }
}

export async function captureInstalledPackage(selected, { seconds, waitSeconds, signal, log, step, move, prepared, reading, includeTranscript = true, identified },
    { env = process.env, launch = spawn, close = requestClose, knownFolder = windowsKnownFolder } = {}) {
  const childEnv = standaloneEnvironment(env);
  const pkg = identified ?? await identifyPackage(selected, childEnv, signal, knownFolder);
  prepared?.();
  log.record(`Installed executable: ${pkg.exe}\nExecutable SHA-256: ${pkg.sha256}`);
  if (typeof pkg.version === 'string') log.record(`Package manifest version: ${JSON.stringify(pkg.version)}`);
  log.record(`Installed data folder: ${pkg.data}\nPackaged host log: ${pkg.file}`);
  const previous = fileIdentity(pkg.file);
  step(`starting ${path.basename(pkg.exe)} and waiting up to ${waitSeconds} seconds for hand frames.`);
  signal?.throwIfAborted();
  // The host's own graceful deadline is a backstop if the console is closed before cleanup can finish.
  const child = launch(pkg.exe, ['--status=stdout', `--exit-after=${waitSeconds + seconds + 15}`], {
    cwd: pkg.cwd, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let launchError, observed, lastState, lastHands, fileError, failure;
  let recording = false, trackingSamples = 0, handSamples = 0, statusSamples = 0, unreadableSamples = 0;
  const stdout = [];
  const done = new Promise(resolve => {
    child.once('error', error => { launchError = error; });
    child.once('close', (code, signal) => resolve({ kind: 'exit', code, signal }));
  });
  child.once('spawn', () => log.record(`Launched process ID: ${child.pid}`));
  const onAbort = () => resolveStop({ kind: 'failure', text: 'The installed-package check was interrupted.' });
  let resolveReady, resolveStop;
  const ready = new Promise(resolve => { resolveReady = resolve; });
  const stopped = new Promise(resolve => { resolveStop = resolve; });
  signal?.addEventListener('abort', onAbort, { once: true });
  if (signal?.aborted) onAbort();
  createInterface({ input: child.stderr }).on('line', line => { if (includeTranscript) log.record(`[package stderr] ${line}`); });
  createInterface({ input: child.stdout }).on('line', line => {
    if (!line.startsWith('@status ')) {
      if (!line.startsWith('@')) stdout.push(line);
      if (HANDS.test(line)) lastHands = HANDS.exec(line)[1];
      return;
    }
    let status;
    try { status = JSON.parse(line.slice(8)); } catch {
      log.record('The installed host reported an unreadable status line.');
      if (recording) unreadableSamples++;
      return;
    }
    if (typeof status?.handState !== 'string') return;
    if (observed === undefined && !fileError) {
      try { observed = fileIdentity(pkg.file); } catch (error) { fileError = error; }
    }
    const { handState, handsHz, hands, pageFps, uptimeS } = status;
    if (handState !== lastState) {
      lastState = handState;
      log.say(`Installed hand tracking: ${handState}${lastHands ? ` — ${lastHands}` : ''}`);
    }
    log.record(`Installed status at ${uptimeS ?? '?'} s: page ${pageFps ?? '?'} fps | hands ${handsHz ?? '?'} fps | ${hands ?? '?'} seen | ${handState}`);
    if (['off', 'failed', 'needs-setup'].includes(handState)) {
      resolveStop({ kind: 'failure', text: `Installed hand tracking ${handState}${lastHands ? `: ${lastHands}` : '.'}` });
    } else if (handState === 'running' && handsHz > 0) {
      resolveReady({ kind: 'ready' });
    }
    if (recording) {
      statusSamples++;
      if (handState === 'running' && handsHz > 0) trackingSamples++;
      if (hands > 0) handSamples++;
    }
  });
  const reason = ({ kind, code, signal, text }, timeout) => launchError?.message ?? (kind === 'failure' ? text
    : kind === 'time' ? timeout : code === 3 ? 'Another host may already be running. Close it before checking the installed package.'
      : `The installed executable exited early (${signal ?? `code ${code}`}).`);
  try {
    const starting = countDown(waitSeconds, 'No hand frames yet. Stopping.', { upTo: true });
    const startup = await until(waitSeconds * 1000, done, stopped, ready);
    starting.end();
    if (startup.kind !== 'ready') throw new Error(reason(startup, `No hand frames arrived within ${waitSeconds} seconds${lastHands ? `: ${lastHands}` : '.'}`));
    step(`recording for ${seconds} seconds. ${move}`);
    recording = true;
    const counting = countDown(seconds, 'Closing the app.');
    const capture = await until(seconds * 1000, done, stopped);
    counting.end();
    if (capture.kind !== 'time') throw new Error(reason(capture));
  } catch (error) { failure = error; }
  finally {
    signal?.removeEventListener('abort', onAbort);
    recording = false;
    step('closing only the installed app this check started and collecting its log. You can stop moving.');
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      await until(3100, done, close(child));
      if ((await until(5000, done)).kind === 'time') {
        log.record('The installed host did not close normally; ending only the process this check started.');
        child.kill();
        failure ??= new Error('The installed host did not close normally.');
      }
    }
    const exit = await until(3000, done);
    if (exit.kind === 'time') {
      child.stdout.destroy();
      child.stderr.destroy();
      failure ??= new Error('The installed host did not release its output.');
    } else {
      log.record(`Installed process exit: ${exit.signal ?? `code ${exit.code}`}`);
      if (exit.code !== 0) failure ??= new Error(reason(exit));
    }
    try {
      if (fileError) throw fileError;
      const text = readCapture(pkg, previous, observed, stdout);
      if (includeTranscript) log.record(`\nhost.log of this installed run (${pkg.file}):\n${text}\n`);
    } catch (error) {
      log.record(`No attributable packaged host.log: ${error.message}`);
      if (includeTranscript && stdout.length) log.record(`\nDiagnostic output from the launched child:\n${stdout.join('\n')}\n`);
      failure ??= new Error(`Could not capture this launch's host.log: ${error.message}`);
    }
  }
  if (failure) throw failure;
  reading?.({ label:'Installed host', executableSha256:pkg.sha256, samples:statusSamples, trackingSamples, handSamples });
  // A status line the capture could not read is a sample its counts leave out, so they are no whole reading of the capture.
  return { results: [`The installed host reported hand frames. During the capture, ${trackingSamples} of ${statusSamples} status samples showed running tracking and ${handSamples} showed a hand.`],
    missing: unreadableSamples ? [`Unreadable status lines: ${unreadableSamples}.`] : [] };
}
