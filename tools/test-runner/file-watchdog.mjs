import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processTable } from './processes.mjs';

const preload = new URL('./watch-test-worker.mjs', import.meta.url).href;
const reporter = new URL('./watch-test-reporter.mjs', import.meta.url).href;

async function stopWorker(pid) {
  if (process.platform === 'win32') {
    // Killing just Node can leave Chrome and other fixture children holding the worker's pipes.
    const stopped = await new Promise(resolve => execFile('taskkill.exe', ['/PID', String(pid), '/T', '/F'],
      { windowsHide: true, timeout: 5000 }, error => resolve(!error)));
    if (stopped) return;
  }
  try { process.kill(pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
}

/**
 * The node arguments the deadline needs before `--test`: the worker preload and the reporter that says when Node has
 * finished with each file. Reporters and destinations pair by position, and naming any reporter drops Node's default.
 */
function watchdogArguments(testArgs) {
  let reporters = 0, destinations = 0;
  for (const arg of testArgs) {
    if (/^--test-reporter(=|$)/.test(arg)) reporters++;
    else if (/^--test-reporter-destination(=|$)/.test(arg)) destinations++;
  }
  const own = [`--test-reporter=${reporter}`, '--test-reporter-destination=stdout'];
  if (!reporters && !destinations) return [`--import=${preload}`, '--test-reporter=spec', '--test-reporter-destination=stdout', ...own];
  return [`--import=${preload}`, ...own, ...(reporters === 1 && !destinations ? ['--test-reporter-destination=stdout'] : [])];
}

/**
 * The running processes a test process left: its descendants, each started after its parent. `since` is when it began;
 * a process that has since taken its id is not its child.
 */
function leftoverProcesses(table, pid, since) {
  const reused = table.find(entry => entry.pid === pid && entry.created > since);
  const found = [], seen = new Set([pid]);
  for (let parents = [{ pid, created: since, until: reused ? reused.created : Infinity }]; parents.length;) {
    const next = [];
    for (const parent of parents) {
      for (const entry of table) {
        if (entry.ppid !== parent.pid || seen.has(entry.pid) || entry.created < parent.created || entry.created >= parent.until) continue;
        seen.add(entry.pid);
        found.push(entry);
        next.push({ ...entry, until: Infinity });
      }
    }
    parents = next;
  }
  return found;
}

/**
 * Runs `run(nodeArgs, env, onSpawn)` with a deadline of `limit` ms for each test file, from its process's start until
 * Node has finished with it. At the deadline it ends the file's process, or, when that has exited, the processes it left,
 * and calls `onTimeout(file, { active, left, limit })`: `left` lists what was ended for an exited process.
 */
export async function withFileWatchdog(limit, { cwd, env, testArgs = [], onTimeout }, run) {
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > 2 ** 31 - 1) throw new Error('XRB_TEST_FILE_LIMIT_MS must be a positive Node timer interval in milliseconds');
  const key = randomUUID(), sockets = new Set(), stopping = [], files = new Map(), finished = new Set();
  let expired = false, coordinator;
  const local = file => file.startsWith('file:') ? fileURLToPath(file) : file;
  const id = file => { const full = path.resolve(cwd, local(file)); return process.platform === 'win32' ? full.toLowerCase() : full; };
  function expire(worker) {
    expired = true;
    files.delete(id(worker.file));
    const file = path.relative(cwd, local(worker.file)).split(path.sep).join('/');
    if (!worker.exited) {
      stopping.push(stopWorker(worker.pid).catch(error => console.error(`[test-runner] Could not stop ${file}: ${error.message}`)));
      onTimeout(file, { active: worker.active.map(name => name.replace(/\s+/g, ' ')), limit });
      return;
    }
    // Node still waits for the output of a file whose process has exited: something the file started holds it open.
    stopping.push((async () => {
      let left = [];
      try { left = leftoverProcesses(await processTable(), worker.pid, worker.since); }
      catch (error) { console.error(`[test-runner] Could not find what ${file} left running: ${error.message}`); }
      for (const entry of left) await stopWorker(entry.pid).catch(error => console.error(`[test-runner] Could not stop ${entry.name} ${entry.pid} of ${file}: ${error.message}`));
      onTimeout(file, { active: [], left, limit });
    })());
  }
  const server = createServer(socket => {
    sockets.add(socket);
    let buffer = '', worker, fed = false;
    socket.setEncoding('utf8');
    socket.on('error', () => socket.destroy());
    socket.once('close', () => { sockets.delete(socket); if (worker) worker.exited = true; });
    socket.on('data', chunk => {
      buffer += chunk;
      for (let end; (end = buffer.indexOf('\n')) >= 0;) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        let event;
        try { event = JSON.parse(line); } catch { socket.destroy(); return; }
        if (fed) {
          if (typeof event?.finished !== 'string') continue;
          const entry = files.get(id(event.finished));
          if (entry) { clearTimeout(entry.timer); files.delete(id(event.finished)); } else finished.add(id(event.finished));
        } else if (!worker) {
          if (event?.key !== key || !coordinator) { socket.destroy(); return; }
          // The reporter in Node's test coordinator says when Node has finished with each file.
          if (event.runner === coordinator) { fed = true; continue; }
          if (event.parent !== coordinator || !Number.isSafeInteger(event.pid) || event.pid <= 0 || typeof event.file !== 'string') { socket.destroy(); return; }
          // The worker's own start: whatever it starts is younger.
          worker = { file: event.file, pid: event.pid, since: Number.isFinite(event.started) ? event.started : Date.now(), active: [], exited: false };
          // The preload registers from the worker process, not from Node's queue or ordered reporter.
          if (finished.has(id(worker.file))) continue;
          worker.timer = setTimeout(() => expire(worker), limit);
          files.set(id(worker.file), worker);
        } else if (Array.isArray(event) && event.every(name => typeof name === 'string')) worker.active = event;
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const status = await run(watchdogArguments(testArgs), { ...env, XRB_TEST_WATCHDOG: `${server.address().port}:${key}` }, child => { coordinator = child.pid; });
    return expired && status === 0 ? 1 : status;
  } finally {
    for (const entry of files.values()) clearTimeout(entry.timer);
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(resolve));
    await Promise.all(stopping);
  }
}
